// The entry flow (packet identity-oidc, O6; identity §4.1, §4.3, §4.4; save sync §7, rule 3): a device gets a profile
// only by signing in with the provider, and the first sign-in of an account carries an invite and a username. The
// screens are routes/join.tsx, routes/auth.tsx and routes/me.tsx; this is their logic, with no DOM, so the unit tests
// drive it on Node.
import type { ApiClient, Failure } from '@toheplay/api-client';
import type { LockManagerLike } from '../host/lock.ts';
import type { Profile, SyncStore } from '../store/types.ts';
import { SYNC_LOCK, withLock } from './locks.ts';
import { switchProfile, unsyncedCount } from './transactions.ts';

export const INVITE_CODE_LENGTH = 20;
/** How long the username screen waits after the last key before it asks whether the name is free `[A]`. */
export const USERNAME_CHECK_DELAY_MS = 500;
/** A username as the server reads it (identity §2.2), after trimming. */
export const USERNAME_PATTERN = /^[A-Za-z0-9_.]{3,20}$/;

const CROCKFORD = /^[0-9A-HJKMNP-TV-Z]+$/;

/** Rule 3: until the device holds its profile on the server, every route shows `/play/join` and no game starts. */
export function needsEntry(profile: Profile | undefined): boolean {
  return profile?.server !== 'created';
}

/** Crockford base32 as the server reads it (identity §4): upper case, I and L as 1, O as 0, no dashes or spaces. */
export function normalizeCode(input: string): string {
  return input.toUpperCase().replace(/[\s-]/g, '').replace(/[IL]/g, '1').replace(/O/g, '0');
}

/** A typed invite, normalised; anything but 20 Crockford characters is `undefined`. */
export function readTypedCode(input: string): string | undefined {
  const code = normalizeCode(input);
  return CROCKFORD.test(code) && code.length === INVITE_CODE_LENGTH ? code : undefined;
}

/** `#invite=<code>`, as the owner's command writes the link; normalised, not yet checked. */
export function readFragment(hash: string): string | undefined {
  const match = /^#invite=([^&]*)$/.exec(hash);
  if (!match) return undefined;
  try {
    return normalizeCode(decodeURIComponent(match[1] as string));
  } catch {
    return undefined;
  }
}

/** The invite and username a first sign-in carries through the provider's round trip. */
export interface PendingInvite {
  readonly code: string;
  readonly username: string;
}

/**
 * Where the invite waits while the browser is at the provider: the tab's `sessionStorage` in the page (runtime.ts).
 * Read once by the finish, then cleared.
 */
export interface PendingStore {
  read(): PendingInvite | undefined;
  write(invite: PendingInvite): void;
  clear(): void;
}

/** What starting or finishing a sign-in came to. */
export type EntryOutcome =
  /** The device holds the profile. `created`: the invite made it. */
  | { readonly kind: 'joined'; readonly profile: Profile; readonly created: boolean }
  /** The account holds no profile, and no invite came: an invite is needed once. */
  | { readonly kind: 'no-profile' }
  /** The provider's round trip did not check out (another tab, an old link, a refusal): sign in again. */
  | { readonly kind: 'sign-in-failed' }
  /** Someone has that username; the invite is still live. */
  | { readonly kind: 'username-taken' }
  /** A wrong, expired, used or revoked invite. */
  | { readonly kind: 'invalid-code' }
  /** The invite or the username is malformed. */
  | { readonly kind: 'malformed' }
  /** Too many tries: wait `retryAfter` seconds. */
  | { readonly kind: 'try-later'; readonly retryAfter: number }
  /** `403`, `5xx`, a network error, or the provider is down: try again later. */
  | { readonly kind: 'offline' };

export type UsernameCheck = 'available' | 'taken' | 'invalid-code' | 'malformed' | 'unknown';

/** What the switch warning says: the profile the device would leave, and how many of its saves are not synced. */
export interface SwitchWarning {
  readonly username: string | null;
  readonly unsynced: number;
}

export type EntryApi = Pick<ApiClient, 'startSignIn' | 'finishSignIn' | 'checkUsername' | 'signOut'>;

export interface EntryOptions {
  readonly store: SyncStore;
  readonly api: EntryApi;
  readonly locks: LockManagerLike | undefined;
  readonly pending: PendingStore;
}

function failure(answer: Failure): EntryOutcome {
  if (answer.status === 400) {
    switch (answer.error) {
      case 'no_profile':
        return { kind: 'no-profile' };
      case 'sign_in_failed':
        return { kind: 'sign-in-failed' };
      case 'invalid_or_expired':
        return { kind: 'invalid-code' };
      default:
        return { kind: 'malformed' };
    }
  }
  if (answer.status === 409) return { kind: 'username-taken' };
  if (answer.status === 429) return { kind: 'try-later', retryAfter: answer.retryAfter ?? 60 };
  return { kind: 'offline' };
}

/** Holds `tohe-sync` exclusive: every request of the sync engine holds it shared, so none runs meanwhile. */
function alone<T>(options: EntryOptions, work: () => Promise<T>): Promise<T> {
  return withLock(options.locks, SYNC_LOCK, work, 'exclusive');
}

/** When the device holds a profile on the server: who it is, and how many of its saves a switch sets aside. */
export async function switchWarning(store: SyncStore): Promise<SwitchWarning | undefined> {
  return store.transaction(async (tx) => {
    const held = await tx.profile();
    if (held?.server !== 'created') return undefined;
    return { username: held.username, unsynced: await unsyncedCount(tx, held.id) };
  });
}

/** The username screen's check (identity §4.1, start): it needs a live invite, and remembers one that is dead. */
export class UsernameChecker {
  private readonly deadCodes = new Set<string>();
  private readonly api: Pick<EntryApi, 'checkUsername'>;

  constructor(api: Pick<EntryApi, 'checkUsername'>) {
    this.api = api;
  }

  isDead(code: string): boolean {
    return this.deadCodes.has(code);
  }

  async check(code: string, username: string): Promise<UsernameCheck> {
    if (this.deadCodes.has(code)) return 'invalid-code';
    const trimmed = username.trim();
    if (!USERNAME_PATTERN.test(trimmed)) return 'malformed';
    const answer = await this.api.checkUsername({ code, username: trimmed });
    if (answer.ok) return answer.body.available ? 'available' : 'taken';
    if (answer.status === 400 && answer.error === 'invalid_or_expired') {
      this.deadCodes.add(code);
      return 'invalid-code';
    }
    if (answer.status === 400) return 'malformed';
    return 'unknown';
  }
}

/**
 * Starts a sign-in (identity §4.1, start): keeps the invite for the way back, and answers the provider's URL for the
 * page to go to. Without an invite, any pending one is dropped, so an old invite never rides along.
 */
export async function startSignIn(
  options: Pick<EntryOptions, 'api' | 'pending'>,
  invite?: PendingInvite,
): Promise<{ readonly kind: 'redirect'; readonly url: string } | EntryOutcome> {
  if (invite === undefined) options.pending.clear();
  else {
    const username = invite.username.trim();
    if (readTypedCode(invite.code) === undefined || !USERNAME_PATTERN.test(username)) return { kind: 'malformed' };
    options.pending.write({ code: invite.code, username });
  }
  const answer = await options.api.startSignIn().catch(() => undefined);
  if (answer?.ok) return { kind: 'redirect', url: answer.body.url };
  return answer ? failure(answer) : { kind: 'offline' };
}

/** What finishing came to, with the invite it carried, so the screen can offer it again (a new username, a retry). */
export interface Finished {
  readonly outcome: EntryOutcome;
  readonly invite: PendingInvite | undefined;
}

/**
 * Finishes a sign-in with the provider's redirect (identity §4.1, finish): alone under `tohe-sync` exclusive, from
 * the request to the profile it writes, so no request of the old profile is in flight meanwhile. On success the
 * device switches to the profile (§4.4): the old profile's unpushed saves are set aside.
 */
export async function finishSignIn(options: EntryOptions, query: string): Promise<Finished> {
  const invite = options.pending.read();
  options.pending.clear();
  const outcome = await alone(options, async (): Promise<EntryOutcome> => {
    const answer = await options.api.finishSignIn({ query, ...(invite === undefined ? {} : { invite }) });
    if (!answer.ok) return failure(answer);
    const profile: Profile = { id: answer.body.profileId, username: answer.body.username, server: 'created' };
    await options.store.transaction((tx) => switchProfile(tx, profile));
    return { kind: 'joined', profile, created: answer.body.created };
  }).catch((error: unknown): EntryOutcome => {
    console.error('play: the sign-in did not finish', error);
    return { kind: 'offline' };
  });
  return { outcome, invite };
}

export type SignOutOutcome = { readonly kind: 'signed-out'; readonly setAside: number } | { readonly kind: 'offline' };

/**
 * Signs this device out (identity §4.3): the server deletes the device first, so a failure leaves the device signed
 * in; then, in one transaction, the profile's unpushed saves are set aside and `meta.profile` goes.
 */
export async function signOut(options: Pick<EntryOptions, 'store' | 'api' | 'locks'>): Promise<SignOutOutcome> {
  return withLock(
    options.locks,
    SYNC_LOCK,
    async (): Promise<SignOutOutcome> => {
      const answer = await options.api.signOut().catch(() => undefined);
      if (!answer?.ok) return { kind: 'offline' };
      const setAside = await options.store.transaction((tx) => switchProfile(tx, undefined));
      return { kind: 'signed-out', setAside };
    },
    'exclusive',
  );
}

// The entry flow (packet K5b, B2 and B12; identity §4.1, §4.3, §4.4; save sync §7, rule 3): an invite or a link code
// puts a profile on the device, and a device holding another profile switches. The screens are routes/join.tsx; this
// is their logic, with no DOM, so the unit tests drive it on Node.
import type { ApiClient, Failure } from '@toheplay/api-client';
import type { LockManagerLike } from '../host/lock.ts';
import type { Profile, SyncStore } from '../store/types.ts';
import { SYNC_LOCK, withLock } from './locks.ts';
import { switchProfile, unsyncedCount } from './transactions.ts';

export const INVITE_CODE_LENGTH = 20;
export const LINK_CODE_LENGTH = 10;
/** How long the username screen waits after the last key before it asks whether the name is free `[A]`. */
export const USERNAME_CHECK_DELAY_MS = 500;
/** A username as the server reads it (identity §2.2), after trimming. */
export const USERNAME_PATTERN = /^[A-Za-z0-9_.]{3,20}$/;

const CROCKFORD = /^[0-9A-HJKMNP-TV-Z]+$/;

export type CodeKind = 'invite' | 'link';

/** Rule 3: until the device holds its profile on the server, every route shows `/play/join` and no game starts. */
export function needsEntry(profile: Profile | undefined): boolean {
  return profile?.server !== 'created';
}

export interface EntryCode {
  readonly kind: CodeKind;
  /** Normalised: upper case, `I` and `L` as `1`, `O` as `0`, no dashes or spaces. */
  readonly code: string;
}

/** Crockford base32 as the server reads it (identity §4): upper case, I and L as 1, O as 0, no dashes or spaces. */
export function normalizeCode(input: string): string {
  return input.toUpperCase().replace(/[\s-]/g, '').replace(/[IL]/g, '1').replace(/O/g, '0');
}

/** A typed code: 20 characters is an invite, 10 a link code (identity §4); anything else is `undefined`. */
export function readTypedCode(input: string): EntryCode | undefined {
  const code = normalizeCode(input);
  if (!CROCKFORD.test(code)) return undefined;
  if (code.length === INVITE_CODE_LENGTH) return { kind: 'invite', code };
  if (code.length === LINK_CODE_LENGTH) return { kind: 'link', code };
  return undefined;
}

/** `#invite=<code>` or `#link=<code>`, as the owner's command and `/play/me` write the links. */
export function readFragment(hash: string): EntryCode | undefined {
  const match = /^#(invite|link)=([^&]*)$/.exec(hash);
  if (!match) return undefined;
  let raw: string;
  try {
    raw = decodeURIComponent(match[2] as string);
  } catch {
    return undefined;
  }
  return { kind: match[1] as CodeKind, code: normalizeCode(raw) };
}

/** The redemption's nonce (identity §4.1, step 3): 32 random bytes, base64url. Kept in memory for this page only. */
export function newNonce(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

/** What a redemption came to: B2's outcomes (1) to (7). */
export type EntryOutcome =
  /** (1) The device holds the profile. */
  | { readonly kind: 'joined'; readonly profile: Profile }
  /** (3) Someone has that username. */
  | { readonly kind: 'username-taken' }
  /** (4) A wrong, expired, used or revoked code. */
  | { readonly kind: 'invalid-code' }
  /** (5) The code or the username is malformed. */
  | { readonly kind: 'malformed' }
  /** (6) Too many tries: wait `retryAfter` seconds. */
  | { readonly kind: 'try-later'; readonly retryAfter: number }
  /** (7) `403`, `5xx`, a network error: the network is needed once. */
  | { readonly kind: 'offline' };

export type UsernameCheck = 'available' | 'taken' | 'invalid-code' | 'malformed' | 'unknown';

/** What B12's confirm screen says: the profile the device would leave, and how many of its saves are not synced. */
export interface SwitchWarning {
  readonly username: string | null;
  readonly unsynced: number;
}

export type EntryApi = Pick<ApiClient, 'redeemInvite' | 'checkUsername' | 'redeemLinkCode'>;

export interface EntryOptions {
  readonly store: SyncStore;
  readonly api: EntryApi;
  readonly locks: LockManagerLike | undefined;
  readonly randomUUID?: () => string;
  readonly nonce?: () => string;
}

function failure(answer: Failure): EntryOutcome {
  if (answer.status === 400)
    return answer.error === 'invalid_request' ? { kind: 'malformed' } : { kind: 'invalid-code' };
  if (answer.status === 429) return { kind: 'try-later', retryAfter: answer.retryAfter ?? 60 };
  return { kind: 'offline' };
}

/** What an invite redemption sent under one code: kept so a retry sends the same body (identity §4.1, step 6). */
interface SentInvite {
  profileId: string;
  /** Set while the last answer may have been lost: the retry sends this username, whatever the field holds. */
  username: string | undefined;
}

/**
 * One entry, for the life of the `/play/join` page. It keeps the nonce and, per code, the profile id it sent, so a
 * retry after a lost answer sends the same body whatever `meta.profile` holds by then (review round 2, M1). It sends
 * one redemption at a time, holding `tohe-sync` exclusive from the request to the profile it writes, so no other
 * request of the device is in flight meanwhile (M2).
 */
export class Entry {
  /** Codes that answered `invalid_or_expired`: never checked or sent again (B2). Per code (round 2, L3). */
  private readonly deadCodes = new Set<string>();
  private readonly nonce: string;
  /** Per invite code, what was sent. */
  private readonly sent = new Map<string, SentInvite>();
  private busy: Promise<EntryOutcome> | undefined;
  private readonly options: EntryOptions;
  private readonly randomUUID: () => string;

  constructor(options: EntryOptions) {
    this.options = options;
    this.randomUUID = options.randomUUID ?? (() => crypto.randomUUID());
    this.nonce = (options.nonce ?? newNonce)();
  }

  /** Whether a redemption is waiting for its answer. */
  get redeeming(): boolean {
    return this.busy !== undefined;
  }

  /** Whether the code answered `invalid_or_expired`. */
  isDead(code: string): boolean {
    return this.deadCodes.has(code);
  }

  /** The username a retry of this invite will send, when its last answer may have been lost. */
  pinnedUsername(code: string): string | undefined {
    return this.sent.get(code)?.username;
  }

  /** When the device holds a profile on the server: who it is, and how many of its saves a switch sets aside. */
  async switchWarning(): Promise<SwitchWarning | undefined> {
    return this.options.store.transaction(async (tx) => {
      const held = await tx.profile();
      if (held?.server !== 'created') return undefined;
      return { username: held.username, unsynced: await unsyncedCount(tx, held.id) };
    });
  }

  /** Asks whether the username is free under this invite (identity §4.1, step 2). Never while redeeming. */
  async checkUsername(code: string, username: string): Promise<UsernameCheck> {
    if (this.deadCodes.has(code)) return 'invalid-code';
    const trimmed = username.trim();
    if (!USERNAME_PATTERN.test(trimmed)) return 'malformed';
    if (this.busy) return 'unknown';
    const answer = await this.options.api.checkUsername({ code, username: trimmed });
    if (answer.ok) return answer.body.available ? 'available' : 'taken';
    if (answer.status === 400 && answer.error === 'invalid_or_expired') {
      this.deadCodes.add(code);
      return 'invalid-code';
    }
    if (answer.status === 400) return 'malformed';
    return 'unknown';
  }

  /** Redeems an invite (identity §4.1): one request at a time, alone, under `tohe-sync` exclusive. */
  redeemInvite(code: string, username: string): Promise<EntryOutcome> {
    return this.once(() => this.invite(code, username.trim()));
  }

  /** Redeems a link code (identity §4.3), alone, under `tohe-sync` exclusive. */
  redeemLinkCode(code: string): Promise<EntryOutcome> {
    return this.once(() =>
      this.alone(async () => {
        const answer = await this.options.api.redeemLinkCode({ code });
        if (answer.ok) return this.joined(answer.body);
        const outcome = failure(answer);
        if (outcome.kind === 'invalid-code') this.deadCodes.add(code);
        return outcome;
      }),
    );
  }

  /** Holds `tohe-sync` exclusive: every request of the sync engine holds it shared, so none runs meanwhile. */
  private alone<T>(work: () => Promise<T>): Promise<T> {
    return withLock(this.options.locks, SYNC_LOCK, work, 'exclusive');
  }

  private once(work: () => Promise<EntryOutcome>): Promise<EntryOutcome> {
    if (this.busy) return this.busy;
    const busy = work()
      .catch((error: unknown): EntryOutcome => {
        console.error('play: the entry flow failed', error);
        return { kind: 'offline' };
      })
      .finally(() => {
        this.busy = undefined;
      });
    this.busy = busy;
    return busy;
  }

  private async invite(code: string, typed: string): Promise<EntryOutcome> {
    const { store, api } = this.options;
    if (this.deadCodes.has(code)) return { kind: 'invalid-code' };
    let idRetried = false;
    for (;;) {
      const sent = this.sent.get(code) ?? { profileId: await this.newProfileId(), username: undefined };
      this.sent.set(code, sent);
      const username = sent.username ?? typed;
      const outcome = await this.alone(async (): Promise<EntryOutcome | 'new-id'> => {
        const answer = await api.redeemInvite({ code, username, profileId: sent.profileId, nonce: this.nonce });
        if (answer.ok) return this.joined(answer.body);
        if (answer.status === 409 && answer.error === 'profile_id_taken' && !idRetried) return 'new-id';
        if (answer.status === 409 && answer.error === 'username_taken') return { kind: 'username-taken' };
        return failure(answer);
      });
      if (outcome === 'new-id') {
        // (2) A new id, then redeem again, once.
        idRetried = true;
        const id = this.randomUUID();
        if ((await store.profile())?.server !== 'created') {
          await store.transaction((tx) => switchProfile(tx, { id, username: null, server: 'local' }));
        }
        this.sent.set(code, { profileId: id, username: undefined });
        continue;
      }
      // Only an answer that may have been lost keeps the username for the retry; any other lets the player change it.
      sent.username = outcome.kind === 'offline' ? username : undefined;
      if (outcome.kind === 'invalid-code') this.deadCodes.add(code);
      return outcome;
    }
  }

  /**
   * The id an invite creates, chosen once per code: on a device without a profile on the server, the local profile's
   * (written now if there is none, identity §4.1 step 1); on a device holding one, a new id, kept in memory until the
   * switch (B12).
   */
  private async newProfileId(): Promise<string> {
    const { store } = this.options;
    const held = await store.profile();
    if (held?.server === 'created') return this.randomUUID();
    return (await store.ensureProfile()).id;
  }

  /** (1): the switch of B12 when the device held another profile, then `meta.profile` as the server answered. */
  private async joined(body: { profileId: string; username: string }): Promise<EntryOutcome> {
    const profile: Profile = { id: body.profileId, username: body.username, server: 'created' };
    await this.options.store.transaction((tx) => switchProfile(tx, profile));
    return { kind: 'joined', profile };
  }
}

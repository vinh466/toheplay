// What the sync tests share: a fake API that keeps saves by the rules of save sync §3–§4, answers that a test scripts
// instead, and the hub's rule-2 write against the in-memory store.
import type { Failure, Result } from '@toheplay/api-client';
import type { JsonValue } from '@toheplay/contract';
import type { LockMode } from '../src/host/lock.ts';
import { MemoryStore } from '../src/store/memory.ts';
import type { SaveRecord } from '../src/store/types.ts';
import { writeUnderRule2 } from '../src/store/write-save.ts';
import type { SyncApi } from '../src/sync/engine.ts';
import type { EntryApi } from '../src/sync/entry.ts';
import { MemoryLocks } from '../src/sync/locks.ts';

export const P = '3f1c2a8e-5b7d-4e2f-9a1b-6c8d0e2f4a6b';
export const G = 'hello';

type PushKey = 'POST /api/saves/{profileId}/{gameId}';

export function fail(status: number, error: string, body?: unknown, retryAfter?: number): Failure {
  return { ok: false, status, error, retryAfter, body: body ?? (status === 0 ? undefined : { error }) };
}

export const lost = (): Failure => fail(0, 'network');

/** A promise the test settles. */
export class Deferred<T> {
  resolve!: (value: T) => void;
  readonly promise = new Promise<T>((resolve) => {
    this.resolve = resolve;
  });
}

export interface SentPush {
  readonly profileId: string;
  readonly gameId: string;
  readonly body: string;
  readonly keepalive: boolean;
}

type Scripted<T> = () => T | Promise<T>;

/**
 * The server's half, in memory: a push is a compare-and-set with §4's replay row; `held` is the profile the device's
 * cookie holds. A test pushes scripted answers to take over a call.
 */
export class FakeServer implements SyncApi, EntryApi {
  readonly saves = new Map<string, { revision: number; data: string }>();
  held: string | undefined;
  readonly known = new Set([G]);
  readonly pushes: SentPush[] = [];
  readonly calls: string[] = [];
  readonly script = {
    push: [] as Scripted<Result<PushKey>>[],
    get: [] as Scripted<Result<'GET /api/saves/{profileId}/{gameId}'>>[],
    list: [] as Scripted<Result<'GET /api/saves/{profileId}'>>[],
    me: [] as Scripted<Result<'GET /api/identity/me'>>[],
    startSignIn: [] as Scripted<Result<'POST /api/identity/sign-in/start'>>[],
    finishSignIn: [] as Scripted<Result<'POST /api/identity/sign-in/finish'>>[],
    checkUsername: [] as Scripted<Result<'POST /api/identity/usernames/check'>>[],
    signOut: [] as Scripted<Result<'POST /api/identity/me/sign-out'>>[],
  };
  /** Every finish body sent. */
  readonly finishBodies: unknown[] = [];
  /** The profile the signing-in account holds at the provider, if any; a finish with an invite makes one. */
  account: { profileId: string; username: string } | undefined;
  revisionCounter = 0;

  constructor(held: string | undefined = P) {
    this.held = held;
  }

  /** The server's save, as the test reads it. */
  save(gameId = G, profileId = P): { revision: number; data: unknown } | undefined {
    const found = this.saves.get(`${profileId}:${gameId}`);
    return found && { revision: found.revision, data: JSON.parse(found.data) };
  }

  put(revision: number, data: JsonValue, gameId = G, profileId = P): void {
    this.saves.set(`${profileId}:${gameId}`, { revision, data: JSON.stringify(data) });
  }

  async pushSave(profileId: string, gameId: string, body: string, options?: { keepalive?: boolean }) {
    this.calls.push('push');
    this.pushes.push({ profileId, gameId, body, keepalive: options?.keepalive === true });
    const scripted = this.script.push.shift();
    if (scripted) return scripted();
    if (profileId !== this.held || !this.known.has(gameId)) return fail(404, 'not_found');
    const parsed = JSON.parse(body) as { baseRevision: number | null; data: unknown };
    const text = JSON.stringify(parsed.data);
    const key = `${profileId}:${gameId}`;
    const current = this.saves.get(key);
    const ok = (revision: number) =>
      ({ ok: true, status: 200, body: { revision, updatedAt: '2026-12-14T00:00:00.000Z' } }) as const;
    if (current && current.data === text) return ok(current.revision);
    if (!current) {
      if (parsed.baseRevision !== null) {
        return fail(409, 'conflict', { error: 'conflict', revision: null, updatedAt: null });
      }
      this.saves.set(key, { revision: 1, data: text });
      return ok(1);
    }
    if (parsed.baseRevision !== current.revision) {
      return fail(409, 'conflict', { error: 'conflict', revision: current.revision, updatedAt: 'x' });
    }
    this.saves.set(key, { revision: current.revision + 1, data: text });
    return ok(current.revision + 1);
  }

  async getSave(profileId: string, gameId: string) {
    this.calls.push('get');
    const scripted = this.script.get.shift();
    if (scripted) return scripted();
    const current = this.saves.get(`${profileId}:${gameId}`);
    if (profileId !== this.held || !current) return fail(404, 'not_found');
    return {
      ok: true,
      status: 200,
      body: {
        gameId,
        revision: current.revision,
        updatedAt: 'x',
        bytes: current.data.length,
        data: JSON.parse(current.data),
      },
    } as const;
  }

  async listSaves(profileId: string) {
    this.calls.push('list');
    const scripted = this.script.list.shift();
    if (scripted) return scripted();
    if (profileId !== this.held) return fail(404, 'not_found');
    const saves = [...this.saves]
      .filter(([key]) => key.startsWith(`${profileId}:`))
      .map(([key, save]) => ({
        gameId: key.slice(profileId.length + 1),
        revision: save.revision,
        updatedAt: 'x',
        bytes: save.data.length,
      }));
    return { ok: true, status: 200, body: { saves } } as const;
  }

  async getMe() {
    this.calls.push('me');
    const scripted = this.script.me.shift();
    if (scripted) return scripted();
    if (!this.held) return fail(404, 'not_found');
    return {
      ok: true,
      status: 200,
      body: { profileId: this.held, username: 'mai', avatar: 'avatar-1', canInvite: false },
    } as const;
  }

  async startSignIn() {
    this.calls.push('startSignIn');
    const scripted = this.script.startSignIn.shift();
    if (scripted) return scripted();
    return { ok: true, status: 200, body: { url: 'https://idp.test/authorize?state=s' } } as const;
  }

  async finishSignIn(body: { query: string; invite?: { code: string; username: string; avatar?: string } }) {
    this.calls.push('finishSignIn');
    this.finishBodies.push(structuredClone(body));
    const scripted = this.script.finishSignIn.shift();
    if (scripted) return scripted();
    let created = false;
    if (!this.account) {
      if (!body.invite) return fail(400, 'no_profile');
      this.account = { profileId: crypto.randomUUID(), username: body.invite.username.toLowerCase() };
      created = true;
    }
    this.held = this.account.profileId;
    const answer = { ...this.account, avatar: 'avatar-1', created };
    return { ok: true, status: created ? 201 : 200, body: answer } as const;
  }

  async checkUsername(_body: { code: string; username: string }) {
    this.calls.push('checkUsername');
    const scripted = this.script.checkUsername.shift();
    if (scripted) return scripted();
    return { ok: true, status: 200, body: { available: true } } as const;
  }

  async signOut() {
    this.calls.push('signOut');
    const scripted = this.script.signOut.shift();
    if (scripted) return scripted();
    this.held = undefined;
    return { ok: true, status: 204, body: undefined } as const;
  }
}

/** A store whose device holds `P` on the server. */
export function heldStore(): MemoryStore {
  const store = new MemoryStore();
  store.current = { id: P, username: 'mai', server: 'created' };
  return store;
}

/** The hub's save (rule 2), as a session that saw the record's current version writes it. */
export async function save(store: MemoryStore, data: JsonValue, gameId = G, profileId = P): Promise<SaveRecord> {
  await store.transaction(async (tx) => {
    const current = await tx.record(profileId, gameId);
    await writeUnderRule2(
      {
        get: async () => current,
        put: (record) => tx.put(record),
        setAside: (kept, reason) => tx.setAside(profileId, gameId, kept, reason),
      },
      {
        profileId,
        gameId,
        data,
        bytes: JSON.stringify(data).length,
        seenVersion: current?.version ?? 0,
        onWriting: () => {},
      },
      Date.now(),
    );
  });
  return (await store.record(profileId, gameId)) as SaveRecord;
}

/** The page's in-memory Web Locks, recording every lock granted as `<name>:<mode>`. */
export class FakeLocks extends MemoryLocks {
  readonly taken: string[] = [];

  override request(
    name: string,
    options: { ifAvailable?: boolean; mode?: LockMode; signal?: AbortSignal },
    callback: (lock: unknown) => Promise<void> | void,
  ): Promise<unknown> {
    return super.request(name, options, (lock) => {
      if (lock) this.taken.push(`${name}:${options.mode ?? 'exclusive'}`);
      return callback(lock);
    });
  }
}

export const quiet = { error: () => {}, warn: () => {} };

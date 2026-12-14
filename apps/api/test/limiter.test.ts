// Identity's limiters (src/modules/identity/limiter.ts): one clean-up timer for the shared table, and reward.
import { RateLimiterPostgres } from 'rate-limiter-flexible';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createIdentityLimiters } from '../src/modules/identity/limiter.ts';
import type { Database } from '../src/platform/db.ts';

// Answers the library's upsert with a row of `points`, as Postgres would; records each statement's values.
function fakeDb(points: number): Database & { readonly values: unknown[][] } {
  const values: unknown[][] = [];
  return {
    values,
    executeQuery: (async (query: { parameters: unknown[] }) => {
      values.push([...query.parameters]);
      return { rows: [{ points, expire: Date.now() + 60_000 }], numAffectedRows: 1n };
    }) as unknown as Database['executeQuery'],
  } as unknown as Database & { readonly values: unknown[][] };
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('identity limiters', () => {
  it('arm the expired-row clean-up once for the whole table', () => {
    const armed = vi
      .spyOn(RateLimiterPostgres.prototype as unknown as { _clearExpiredHourAgo(): void }, '_clearExpiredHourAgo')
      .mockImplementation(() => undefined);
    createIdentityLimiters(fakeDb(1));
    expect(armed).toHaveBeenCalledTimes(1);
  });

  it('key the buckets as identity spec §6 names them, and reward one point back', async () => {
    vi.spyOn(
      RateLimiterPostgres.prototype as unknown as { _clearExpiredHourAgo(): void },
      '_clearExpiredHourAgo',
    ).mockImplementation(() => undefined);
    const db = fakeDb(1);
    const limiters = createIdentityLimiters(db);
    expect(await limiters.redeemGlobal.consume('global')).toEqual({ kind: 'allowed' });
    expect(await limiters.redeemDevice.consume('d1')).toEqual({ kind: 'allowed' });
    expect(await limiters.usernameCheck.consume('i1')).toEqual({ kind: 'allowed' });
    expect(await limiters.linkIssue.consume('p1')).toEqual({ kind: 'allowed' });
    expect(await limiters.savePush.consume('p1')).toEqual({ kind: 'allowed' });
    expect(await limiters.redeemGlobal.reward('global')).toBeUndefined();
    expect(db.values.map((v) => [v[0], v[1]])).toEqual([
      ['redeem:global', 1],
      ['redeem:dev:d1', 1],
      ['username_check:i1', 1],
      ['link_issue:p1', 1],
      ['save_push:p1', 1],
      ['redeem:global', -1],
    ]);
  });

  it('answer limited past the points, and unavailable when the store fails', async () => {
    vi.spyOn(
      RateLimiterPostgres.prototype as unknown as { _clearExpiredHourAgo(): void },
      '_clearExpiredHourAgo',
    ).mockImplementation(() => undefined);
    expect(await createIdentityLimiters(fakeDb(31)).redeemGlobal.consume('global')).toMatchObject({
      kind: 'limited',
      retryAfterSeconds: expect.any(Number),
    });
    const failing = {
      executeQuery: async () => {
        throw new Error('down');
      },
    } as unknown as Database;
    const limiters = createIdentityLimiters(failing);
    expect(await limiters.redeemGlobal.consume('global')).toMatchObject({ kind: 'unavailable' });
    expect(await limiters.redeemGlobal.reward('global')).toBeInstanceOf(Error);
  });
});

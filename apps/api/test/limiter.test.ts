// Identity's limiters (src/modules/identity/limiter.ts): a store built on a caller's transaction arms no clean-up timer.
import { RateLimiterPostgres } from 'rate-limiter-flexible';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createIdentityLimiters, type LimiterExecutor } from '../src/modules/identity/limiter.ts';
import type { Database } from '../src/platform/db.ts';

// Answers the library's upsert with a row of one point, as Postgres would.
function fakeExecutor(): LimiterExecutor & { readonly calls: number } {
  let calls = 0;
  return {
    get calls() {
      return calls;
    },
    executeQuery: (async () => {
      calls += 1;
      return { rows: [{ points: 1, expire: Date.now() + 60_000 }], numAffectedRows: 1n };
    }) as unknown as LimiterExecutor['executeQuery'],
  };
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('identity limiters', () => {
  it('arm the expired-row clean-up once per limiter, never for a store on a transaction', async () => {
    const armed = vi
      .spyOn(RateLimiterPostgres.prototype as unknown as { _clearExpiredHourAgo(): void }, '_clearExpiredHourAgo')
      .mockImplementation(() => undefined);
    const limiters = createIdentityLimiters(fakeExecutor() as unknown as Database);
    // One timer per shared limiter: device creation, profile churn, save pushes.
    expect(armed).toHaveBeenCalledTimes(3);

    const tx = fakeExecutor();
    for (let i = 0; i < 5; i += 1) {
      expect(await limiters.profileChurn.consume('device', tx)).toEqual({ kind: 'allowed' });
    }
    expect(tx.calls).toBe(5);
    expect(armed).toHaveBeenCalledTimes(3);
  });
});

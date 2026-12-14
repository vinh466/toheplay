// The redemption buckets of identity spec §6, shared by invite and link-code redemptions and `checkUsername`.
//
// Take first, give back on success: before a code is looked up, the request takes one point from its device's bucket
// (only with a valid device cookie), then one from the global bucket. Each `consume` is one atomic statement in the
// store (limiter.ts), so concurrent requests cannot all pass on one remaining point. A request that then finds a live
// code, or a valid replay, gives its points back with `reward`; a wrong code keeps them spent.
import type { IdentityContext, Limited, Unavailable } from './context.ts';
import type { Device } from './devices.ts';
import { type Limiter, REDEEM_GLOBAL_KEY } from './limiter.ts';

// The points a request took, to give back when its code turns out to be live.
export interface TakenPoints {
  readonly kind: 'taken';
  readonly taken: readonly (readonly [Limiter, string])[];
}

export async function takeRedemptionPoints(
  ctx: IdentityContext,
  device: Device | undefined,
): Promise<TakenPoints | Limited | Unavailable> {
  const { redeemDevice, redeemGlobal } = ctx.limiters;
  const taken: (readonly [Limiter, string])[] = [];
  // The device's point first: a device over its bucket answers 429 without spending a global point.
  const steps: (readonly [Limiter, string])[] = [
    ...(device === undefined ? [] : [[redeemDevice, device.id] as const]),
    [redeemGlobal, REDEEM_GLOBAL_KEY] as const,
  ];
  for (const [limiter, key] of steps) {
    const outcome = await limiter.consume(key);
    if (outcome.kind === 'limited') {
      ctx.logger.warn('identity: a redemption bucket is empty, answering 429');
      return { kind: 'limited', retryAfterSeconds: outcome.retryAfterSeconds };
    }
    if (outcome.kind === 'unavailable') {
      ctx.logger.error({ err: outcome.error }, 'identity: rate-limit store unreachable, refusing a redemption');
      return { kind: 'unavailable' };
    }
    taken.push([limiter, key]);
  }
  return { kind: 'taken', taken };
}

// Gives the points back after a live code or a valid replay. A store failure here only leaves the points taken.
export async function giveBack(ctx: IdentityContext, points: TakenPoints): Promise<void> {
  for (const [limiter, key] of points.taken) {
    const error = await limiter.reward(key);
    if (error !== undefined) ctx.logger.warn({ err: error }, 'identity: could not give a redemption point back');
  }
}

export async function limitOrUnavailable(
  ctx: IdentityContext,
  limiter: Limiter,
  key: string,
  what: string,
): Promise<Limited | Unavailable | undefined> {
  const outcome = await limiter.consume(key);
  if (outcome.kind === 'allowed') return undefined;
  if (outcome.kind === 'limited') return { kind: 'limited', retryAfterSeconds: outcome.retryAfterSeconds };
  ctx.logger.error({ err: outcome.error }, `identity: rate-limit store unreachable, refusing ${what}`);
  return { kind: 'unavailable' };
}

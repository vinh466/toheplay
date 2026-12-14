// Events identity publishes (identity spec §3.7), written to tohe_identity.outbox in the transaction of the change.
// Subscribe with `outbox.subscribe<ProfileDeletedEvent>(PROFILE_DELETED, '<module>.<what>', handler)`; handlers are
// idempotent. Re-exported by index.ts.
export const PROFILE_DELETED = 'identity.profile_deleted';
// A profile was deleted by any path: the player's delete or the retention job.
export interface ProfileDeletedEvent {
  readonly type: typeof PROFILE_DELETED;
  readonly payload: { readonly profileId: string };
}

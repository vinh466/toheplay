import type { ModuleMigrations } from '../../../platform/migrations.ts';
import { IDENTITY_MODULE } from '../db.ts';
import * as deviceProfiles from './2026-12-07-001-device-profiles.ts';
import * as privateIdentity from './2026-12-13-001-private-identity.ts';
import * as signIn from './2026-12-19-001-sign-in.ts';
import * as canInvite from './2027-01-02-001-can-invite.ts';
import * as inviteUses from './2027-01-02-002-invite-uses.ts';

export const identityMigrations: ModuleMigrations = {
  module: IDENTITY_MODULE,
  migrations: {
    '2026-12-07-001-device-profiles': deviceProfiles,
    '2026-12-13-001-private-identity': privateIdentity,
    '2026-12-19-001-sign-in': signIn,
    '2027-01-02-001-can-invite': canInvite,
    '2027-01-02-002-invite-uses': inviteUses,
  },
};

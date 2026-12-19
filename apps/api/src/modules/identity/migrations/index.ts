import type { ModuleMigrations } from '../../../platform/migrations.ts';
import { IDENTITY_MODULE } from '../db.ts';
import * as deviceProfiles from './2026-12-07-001-device-profiles.ts';
import * as privateIdentity from './2026-12-13-001-private-identity.ts';
import * as signIn from './2026-12-19-001-sign-in.ts';

export const identityMigrations: ModuleMigrations = {
  module: IDENTITY_MODULE,
  migrations: {
    '2026-12-07-001-device-profiles': deviceProfiles,
    '2026-12-13-001-private-identity': privateIdentity,
    '2026-12-19-001-sign-in': signIn,
  },
};

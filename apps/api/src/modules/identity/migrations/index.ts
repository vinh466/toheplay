import type { ModuleMigrations } from '../../../platform/migrations.ts';
import { IDENTITY_SCHEMA } from '../db.ts';
import * as deviceProfiles from './2026-12-07-001-device-profiles.ts';
import * as privateIdentity from './2026-12-13-001-private-identity.ts';

export const identityMigrations: ModuleMigrations = {
  module: IDENTITY_SCHEMA,
  migrations: {
    '2026-12-07-001-device-profiles': deviceProfiles,
    '2026-12-13-001-private-identity': privateIdentity,
  },
};

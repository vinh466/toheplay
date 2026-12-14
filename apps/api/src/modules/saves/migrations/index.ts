import type { ModuleMigrations } from '../../../platform/migrations.ts';
import { SAVES_MODULE } from '../db.ts';
import * as saves from './2026-12-07-001-saves.ts';

export const savesMigrations: ModuleMigrations = {
  module: SAVES_MODULE,
  migrations: {
    '2026-12-07-001-saves': saves,
  },
};

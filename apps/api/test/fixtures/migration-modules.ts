// Two fixture modules for the runner's integration test. `alpha` uses the schema builder without naming its schema
// (the runner binds it to `tohe_alpha`); `beta` uses raw SQL, which names its schema, `tohe_beta`, itself.
import { type Kysely, sql } from 'kysely';
import type { ModuleMigrations } from '../../src/platform/migrations.ts';

export const alpha: ModuleMigrations = {
  module: 'alpha',
  migrations: {
    '0001-create-widgets': {
      async up(db: Kysely<unknown>) {
        await db.schema
          .createTable('widgets')
          .addColumn('id', 'integer', (c) => c.primaryKey())
          .execute();
      },
    },
    '0002-add-widget-name': {
      async up(db: Kysely<unknown>) {
        await db.schema.alterTable('widgets').addColumn('name', 'text').execute();
      },
    },
  },
};

export const beta: ModuleMigrations = {
  module: 'beta',
  migrations: {
    '0001-create-gadgets': {
      async up(db: Kysely<unknown>) {
        await sql`create table tohe_beta.gadgets (id integer primary key)`.execute(db);
      },
    },
  },
};

export const broken: ModuleMigrations = {
  module: 'broken',
  migrations: {
    '0001-ok': {
      async up(db: Kysely<unknown>) {
        await db.schema.createTable('first').addColumn('id', 'integer').execute();
      },
    },
    '0002-fails': {
      async up(db: Kysely<unknown>) {
        await sql`select * from tohe_broken.does_not_exist`.execute(db);
      },
    },
  },
};

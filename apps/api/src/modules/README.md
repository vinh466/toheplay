# API modules

Each folder here is one module, a bounded context of [ADR-0002](../../../../docs/decisions/0002-architecture-backbone.md)
(rule 1). The list of modules and what each owns is in the
[architecture overview](../../../../docs/architecture/overview.md#api-modules). Built so far: `identity` (devices,
K8; invites and usernames, K8b; sign-in with Google, M1) and `saves` (save sync, K11).

## Layout

```text
modules/<name>/
  index.ts        the public entry point: the only file another module, or src/, may import
  routes.ts       the module's HTTP routes, on a router from platform/http.ts (createRouter)
  db.ts           the module's table types, written by hand, its name and its schema name
  migrations/
    index.ts      the module's ModuleMigrations: { module: '<name>', migrations: { ... } }
    <name>.ts     one migration per file
  ...             anything else is private to the module
```

- **Schema.** A module owns one Postgres schema, `tohe_<module>` (`tohe_saves`), and nothing outside it
  ([ADR-0011](../../../../docs/decisions/0011-schemas-under-one-prefix.md): every schema of the rebuild carries the
  prefix, so it never meets one of v1's in the database both share). `schemaName('<module>')` of
  `platform/schemas.ts` is the only way to name it in code; only raw SQL spells it out. Its migration history
  (`kysely_migration`, `kysely_migration_lock`) lives in that schema too.
- **Migrations** ([Data and migrations](../../../../docs/architecture/overview.md#data-and-migrations)). Kysely
  migrations in TypeScript, keyed by a name that sorts in the order they apply (`2026-12-08-001-create-saves`). Once
  merged, a migration is never edited: add a new one. The runner (`platform/migrations.ts`) takes the module's name
  and hands each migration a Kysely bound to `schemaName(module)`, so `db.schema.createTable('saves')` creates
  `tohe_saves.saves`. Raw `sql` is not rewritten: name the schema in it, `tohe_<module>`. A module's pending
  migrations run in one transaction.
- **Registering.** `src/migrate.ts` lists every module's migrations in the order they run, a module after the modules
  it depends on; `src/app.ts` mounts every module's routes. The API never migrates on start: `pnpm db:migrate` in dev,
  the migration Job in prod.
- **Events and jobs** ([Events and jobs](../../../../docs/architecture/overview.md#events-and-jobs)). A module that
  emits events copies the outbox table of `platform/outbox.ts` into its migrations, in `tohe_<name>`, calls
  `outbox.addSource('<name>')` with its module name, and exports its event types, `<name>.<event>`, from `index.ts`;
  a subscriber calls `outbox.subscribe` while the app is built. A module with scheduled jobs exports its queues from
  `index.ts` (listed in `scheduledQueues` of `src/app.ts`) and registers their handlers on the `JobRegistry`.
- **Types.** `db.ts` holds the tables' Kysely types, by hand, next to the migrations that make them. The module binds
  the platform's Kysely to them: `db.withSchema(SAVES_SCHEMA).withTables<SavesTables>()`, where
  `SAVES_SCHEMA = schemaName('saves')`.

## The boundary rule

`scripts/check-boundaries.ts` checks it in `pnpm verify`:

1. A file in `modules/<a>/` imports another module `<b>` only through `modules/<b>/index.ts`.
2. The rest of `src/` (`app.ts`, `main.ts`, `migrate.ts`) imports a module only through its `index.ts` too.
3. `platform/` imports no module.

Modules also never read another module's tables: they call its `index.ts` or react to its outbox events. Only
relative imports are allowed between files of `src/`; the check cannot follow a subpath import (`#...`) or a dynamic
`import()` of a computed path, and rejects both.

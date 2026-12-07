# Packet K3: API skeleton

- **Milestone:** M0, the walking skeleton.
- **Tier:** T2. The owner reads this packet before the work starts; the master reviews the diff. It settles two
  choices ADR-0003 left to the walking skeleton (see "Decisions").
- **Worker:** `builder`, effort high (migrations and the module boundary check must fit every later module).

## Goal

`apps/api`, the one server process, with nothing domain-specific yet: config, logging, a Kysely pool, a migration
runner that every module will use, a health route, the OpenAPI document checked in, and a CI check that keeps the
modules apart. K8 then only adds the `identity` and `saves` modules.

## Read first

- `AGENTS.md`, `docs/guides/development.md` (including the "Local stack" section once K2 is merged).
- ADR-0002 rule 1 (modules are bounded contexts, each owns its Postgres schema, a CI check enforces it) and rule 6.
- ADR-0003 (Kysely on a `pg` pool; "Not decided here"), ADR-0005 (migrations run as a Job before the API rolls out),
  ADR-0006 (Hono, `@hono/zod-openapi`, Zod 4, pino, Vitest, Testcontainers).
- `docs/architecture/overview.md`, "API modules".

## Decisions

Proposed by the master and accepted by the owner as written (2026-12-07, after reading PR #5: "ok chốt merge").

| # | Point | Decision | Why |
| --- | --- | --- | --- |
| A1 | Migrations | Kysely's `Migrator` with TypeScript migration files. **Each module migrates its own schema** and keeps its own history table in that schema; the runner runs the modules in a fixed order | Built into Kysely, so no new dependency. A module owning its schema then also owns its migration history, which the boundary rule wants |
| A2 | When migrations run | Only through a separate entry point, `migrate` (the Helm Job in K9; a root script in dev). The API never migrates on start | ADR-0005: a migration Job before the API rolls out; one place that changes the schema |
| A3 | Database types | Written by hand, next to each module's migrations | `kysely-codegen` is outside the ADR-0006 table, so it would be a T3 dependency; M0 has few tables. Revisit when the tables grow |
| A4 | Module boundary check | Our own script, `scripts/check-boundaries.ts`, run by `pnpm verify`: a file under `modules/<a>/` may import another module only through `modules/<b>/index.ts`, and `platform/` may not import any module | No new dependency; the rule is small enough for a script with fixtures |
| A5 | Dev reload | `pnpm dev` starts the API with Node's type stripping and no file watcher | The dev host runs out of inotify watches; a polling reload can come later |

## Scope

**In:**

1. **`apps/api`** (`@toheplay/api`, private):
   - `src/main.ts`: reads config, builds the app, serves it with `@hono/node-server` on `TOHE_API_HOST` (default
     `127.0.0.1`) and `TOHE_API_PORT` (default 7100); closes the server and the pool on `SIGTERM` and `SIGINT`.
   - `src/migrate.ts`: runs every module's migrations up (A1, A2), logs each step, exits non-zero on failure.
   - `src/platform/`: `config.ts` (environment parsed with Zod: `DATABASE_URL`, `TOHE_API_HOST`, `TOHE_API_PORT`,
     `LOG_LEVEL`), `db.ts` (the Kysely instance on one `pg` pool), `logger.ts` (pino), `http.ts` (the `OpenAPIHono`
     app under `/api`, JSON errors), `migrations.ts` (the per-module runner).
   - `src/modules/README.md`: how a module is laid out (`index.ts` public entry, `migrations/`, `db.ts` types,
     `routes.ts`), and the boundary rule. No domain module yet.
   - Routes: `GET /api/health` → `200 {"status":"ok"}` without touching the database; `GET /api/health/ready` →
     `200` when `select 1` succeeds, `503` otherwise. Both defined with `@hono/zod-openapi`.
   - **OpenAPI:** a script writes the document to `apps/api/openapi.json`, which is checked in; a test fails when it
     is out of date.
   - Scripts: `dev` (A5, loads the root `.env` if present), `migrate`, `openapi`, `build`, `typecheck`, `test`.
2. **Tests:**
   - unit: config parsing; `/api/health` through `app.request`;
   - integration (`*.int.test.ts`) on `@testcontainers/postgresql`, with the Postgres image tag pinned by K2 in
     `deploy/compose/compose.yaml` (one source: a test fails if the two tags differ): `/api/health/ready` gives 200,
     then 503 after the container stops; the runner applies two fixture modules' migrations into their own schemas
     and history tables, and a second run applies nothing.
   - Integration tests run in `pnpm verify` and in CI (GitHub runners have Docker). Without Docker they fail with a
     clear message.
3. **`scripts/check-boundaries.ts`** (A4) with fixture tests for an allowed and a forbidden import; added to
   `pnpm verify` and documented.
4. **Root:** a `db:migrate` script (`pnpm --filter @toheplay/api migrate`). Catalog entries, exact versions:
   `hono` 4.13.x, `@hono/node-server`, `@hono/zod-openapi`, `zod` 4.6.x, `kysely` 0.29.x, `pg` 8.23.x, `@types/pg`,
   `pino` 10.4.x, `@testcontainers/postgresql` 12.2.x. Check each on npm and report the version.
5. **Docs:** `docs/guides/development.md`, a section "API" (run, migrate, health, tests need Docker);
   `docs/architecture/overview.md`, a short "Data and migrations" section recording A1–A3, linked from ADR-0003's
   "Not decided here" items by reference only (ADR-0003 is accepted and is not edited).

**Out:**

- Any domain module or table (`identity` and `saves` come in K8), the outbox, jobs (pg-boss), WebSockets.
- `packages/api-client` (it comes with K5), Dockerfiles and the Helm Job (K9).
- Any dependency not listed above. A new one is a stop: report it.

## Paths you may change

`apps/api/**`, `scripts/check-boundaries.ts` and its fixtures, `package.json` (scripts only), `pnpm-workspace.yaml`,
`pnpm-lock.yaml` (through pnpm only), `turbo.json`, `.github/workflows/ci.yml` (only if integration tests need a
step), `docs/guides/development.md`, `docs/architecture/overview.md`.

## Done when

Run with Node 26 (`export PATH="$HOME/.nvm/versions/node/v26.13.1/bin:$PATH"`), with Docker available:

- `pnpm install --frozen-lockfile` after the change, then `pnpm verify`, pass, integration tests included. Paste the
  tail.
- With the K2 stack up (`pnpm stack:up`): `pnpm db:migrate` succeeds; `pnpm dev`, then
  `curl --cacert .dev/caddy-root.crt https://toheplay.localhost:8443/api/health/ready` returns 200 through Caddy.
  Stop the API and run `pnpm stack:reset` afterwards.
- A deliberate cross-module import in a fixture makes the boundary check fail.
- `apps/api/openapi.json` is checked in and current.

## Constraints

- Tests use their own throwaway containers, never the dev stack's database and never another project's.
- Never weaken a check. Do not commit, push or open a PR. Do not start file watchers.

## Report

Return: the files changed; the commands run with the tails of their output; the versions resolved; every deviation
from this packet and why; open questions.

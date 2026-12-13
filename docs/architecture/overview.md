---
id: ARCH-overview
title: Architecture overview
status: accepted
date: 2026-12-07
sources:
  - docs/decisions/0002-architecture-backbone.md
  - docs/decisions/0003-data-access-kysely.md
  - docs/decisions/0004-identity-own-module.md
  - docs/decisions/0005-environments-and-delivery.md
  - docs/decisions/0006-stack-baseline.md
---

# Architecture overview

This describes the target system. It is a living document: it changes with the code, and it never contradicts an
accepted ADR. The reasons live in the ADRs; this page says what is.

## Shape

The decision is ADR-0002: a modular monolith, two static web apps, and games as sandboxed guests.

```text
            ┌───────────────────────────── players' host ─────────────────────────────┐
 browser ──►│ /          Discover: static, indexed          apps/site   (Astro)       │
            │ /play …    Play: offline SPA, PWA              apps/play   (Vite React)  │
            │ /api  /ws  API + rooms + jobs, one process     apps/api    (Hono) ──► PostgreSQL
            └──────────────────────────────────────────────────────────────────────────┘
                 │ iframe (sandbox) + postMessage: the Game Contract
            ┌────▼──────────── games. host ─────────────┐
            │ /<game-id>/<version>/   static, immutable │   no session, own CSP
            └───────────────────────────────────────────┘
 later:     console.  apps/console        studio.  apps/studio        (own sign-in each)
```

## Components

| Path | What | Stack (ADR-0006) |
| --- | --- | --- |
| `apps/site` | Discover zone: public game pages, SEO metadata checked at build time | Astro, static |
| `apps/play` | The hub: offline PWA; hosts games in sandboxed iframes; IndexedDB first, then sync | Vite, React, React Router, Dexie, vite-plugin-pwa |
| `apps/api` | HTTP API, WebSocket rooms, jobs; one process, one replica | Hono, @hono/zod-openapi, Zod, Kysely, pg-boss, ws |
| `packages/contract` | Game Contract: manifest schema, `postMessage` protocol, versions N and N−1 ([spec](contracts/game-contract.md)) | Zod (`zod/mini`) |
| `packages/game-sdk` | The SDK a game imports | `zod/mini`, no other dependencies |
| `packages/game-kit` | Conformance: fake hub, production CSP, deterministic checks | Playwright |
| `packages/rules` | Pure rules interface and seeded RNG; runs in the browser, in API worker threads and in the kit | plain TS |
| `packages/api-client` | Typed client, generated from the checked-in OpenAPI document | generated |
| `packages/ui`, `packages/i18n` | Shared tokens, components and messages | decided by the first packet that needs them |
| `games/<id>` | `rules/` (pure), `client/` (any engine), manifest | per game |
| `deploy/compose` | Local dev dependencies | Docker Compose (ADR-0005) |
| `deploy/helm/toheplay` | The chart the infra team installs on k3s | Helm (ADR-0005) |

## API modules

Each module owns its Postgres schema. Other modules reach it only through its public entry point or through outbox
events, and a dependency check in CI enforces this (ADR-0002).

| Module | Owns |
| --- | --- |
| `identity` | Accounts, device profiles, player profiles, sessions, step-up, OAuth links, TOTP, agent tokens, rate limits (ADR-0004) |
| `catalog` | Games, versions, manifests |
| `saves` | Per-game saves and their sync ([save sync](contracts/save-sync.md)) |
| `runs` | Scores, runs, boards, ranked replay |
| `rooms` | Tables, seats, turns, bots, replays |
| `entries` | Table codes and share links |
| `telemetry` | First-party technical counters |
| `notify` | Email outbox |
| `audit` | Append-only audit log |

## Data and migrations

[ADR-0003](../decisions/0003-data-access-kysely.md) left migrations and database types to the walking skeleton (its
"Not decided here"). The skeleton's API packet settled them, accepted by the owner on 2026-12-07
([K3](../plans/m0-walking-skeleton/packets/k3-api-skeleton.md#decisions), A1–A3):

- **Migrations (A1).** Kysely's `Migrator`, with migrations written in TypeScript. Each module migrates its own schema,
  named after the module, and keeps its own history tables (`kysely_migration`, `kysely_migration_lock`) in that
  schema. The runner, `apps/api/src/platform/migrations.ts`, runs the modules one after the other in a fixed order
  (`apps/api/src/migrate.ts`) and stops at the first failure; a module's pending migrations run in one transaction.
- **When they run (A2).** Only through the separate `migrate` entry point: the migration Job before the API rolls out
  in prod ([ADR-0005](../decisions/0005-environments-and-delivery.md)), `pnpm db:migrate` in dev. The API never
  migrates on start.
- **Database types (A3).** Written by hand, in each module's `db.ts`, next to its migrations. `kysely-codegen` would
  be a dependency outside [ADR-0006](../decisions/0006-stack-baseline.md); revisit when the tables grow.

The API holds one Kysely on one `pg` pool. It knows no tables; a module binds it to its schema and its types. The
layout of a module is in [apps/api/src/modules/README.md](../../apps/api/src/modules/README.md).

**Connection budget.** Prod runs PostgreSQL 18.7 on a shared CloudNativePG cluster
([Q-022](../questions.md#q-022-which-postgresql-major-does-prod-run)), where Tò He's role `tohe` may open at most 10
connections; the infra repository gives the API 8 and keeps 2 for a migration (`vinetic-spaces/infra` at `1175f31`,
`system/data/postgres/overlays/production/tohe-database.yaml`). Every pool a process opens counts. The API process:
Kysely 4 and pg-boss 4 `[A]`, with a 10 s `statement_timeout` on the Kysely pool only `[A]`. `migrate`: Kysely 1 and
pg-boss's install 1 `[A]`, with no statement timeout. The numbers live in `apps/api/src/platform/db.ts` and `jobs.ts`;
`apps/api/test/db-pool.test.ts` fails when a sum passes its share, and `connection-budget.int.test.ts` runs both
against a role limited to its share. The API runs one replica (ADR-0002, rule 6), and K9 deploys it with
`strategy: Recreate`, so the old pod stops before the new one starts: a rolling update would hold 8 + 8 connections
for a while. The migration Job uses its own 2, so it may run while the API is up or down. A second replica would need
a new budget.

## Events and jobs

Settled by the packet that built device profiles ([K8](../plans/m0-walking-skeleton/packets/k8-device-profiles.md),
I2 and I3, accepted by the owner on 2026-12-07). The code is `apps/api/src/platform/outbox.ts` and `jobs.ts`.

- **Outbox (I2).** A module that emits events owns a `<schema>.outbox` table, in the shape `outbox.ts` documents, and
  writes an event in the same transaction as the change. Event types are `<module>.<event>`; their payload types live
  in the emitting module's `index.ts`. One row is written per subscriber registered at that moment, so delivery is
  tracked per subscriber, and an event with no subscriber writes nothing.
- **Dispatcher.** In the API process (one replica, ADR-0002 rule 6): every second it claims up to 50 due rows with
  `FOR UPDATE SKIP LOCKED`, counting the attempt and moving the row's next attempt to its back-off time, then calls the
  in-process subscriber and marks the row processed. Delivery is at least once (a crash between the handler and the
  mark delivers again after the back-off), so handlers are idempotent; the event id is the same on every delivery. A
  failing delivery backs off from 30 s, doubling, at most 1 h, and stops after 10 attempts with an `error` log naming
  the event id and the subscriber `[A]`; the row stays, with `failed_at` and `last_error`. One failing subscriber never
  re-runs another. A handler that has not settled after 20 s counts as a failed attempt (below the 30 s lease, so a
  slow handler never runs twice at once), and stopping waits at most 5 s for the pass in progress `[A]`.
- **Jobs (I3).** pg-boss, in its own schema `pgboss` on the API's database, with its own pool of 4 connections `[A]`
  (1 in `migrate`), inside the connection budget ([Data and migrations](#data-and-migrations)).
  Only the `migrate` entry point installs or upgrades that schema, creates every queue (`partition: false`) and stores
  every cron schedule, in UTC. The API starts pg-boss with `migrate: false` and refuses to start, naming
  `pnpm db:migrate`, when the schema, a queue or a schedule is missing. A module declares its queues
  (`<module>.<job>`, cron) in its `index.ts` and registers their handlers while the app is built.

| Queue | Schedule (UTC) | Does |
| --- | --- | --- |
| `identity.retention` | daily 03:15 | Device profiles unused and devices unseen for 90 days, each with its retired id and event ([identity §4.1](identity.md#41-create-and-use-a-device-profile-m0)) |
| `platform.outbox-cleanup` | daily 03:45 | Deletes outbox rows processed more than 7 days ago `[A]` |

## Environments

The decision is ADR-0005.

| Environment | Runs on | Owned by |
| --- | --- | --- |
| Local dev | Docker Compose for dependencies (project `toheplay`, no host port 5432); apps on the host | developers and agents |
| CI | GitHub Actions; Postgres through Testcontainers | this repo |
| Prod | k3s, from this repo's images and Helm chart | infra team |

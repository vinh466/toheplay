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
  - docs/decisions/0008-one-origin-per-game.md
  - docs/decisions/0009-private-app-for-friends.md
  - docs/decisions/0010-first-level-game-hosts.md
  - docs/decisions/0011-schemas-under-one-prefix.md
---

# Architecture overview

This describes the target system. It is a living document: it changes with the code, and it never contradicts an
accepted ADR. The reasons live in the ADRs; this page says what is.

## Shape

The decision is ADR-0002: a modular monolith, two static web apps, and games as sandboxed guests.
[ADR-0008](../decisions/0008-one-origin-per-game.md) gives each game an origin of its own,
[ADR-0010](../decisions/0010-first-level-game-hosts.md) puts that origin one level below the players' host, and
[ADR-0009](../decisions/0009-private-app-for-friends.md) closes the app to invited players; ADR-0008 and ADR-0009 each
supersede ADR-0002 in part, and ADR-0010 supersedes ADR-0008 in part.

```text
            ┌───────────────────────────── players' host ─────────────────────────────┐
 browser ──►│ /          Entry: closed, noindex              apps/site   (Astro)       │
            │ /play …    Play: offline SPA, PWA              apps/play   (Vite React)  │
            │ /api  /ws  API + rooms + jobs, one process     apps/api    (Hono) ──► PostgreSQL
            └──────────────────────────────────────────────────────────────────────────┘
                 │ iframe (sandbox allow-scripts allow-same-origin) + postMessage: the Game Contract
            ┌────▼──────── game-<game-id>.<players' host> ─────────┐
            │ /<version>/   static, immutable; one origin per game │   one games service, no session, own CSP
            └──────────────────────────────────────────────────────┘
 later:     console.  apps/console        studio.  apps/studio        (own sign-in each)
```

- **Entry zone (`/`).** The closed entry page for invited players; a privacy notice comes later. Nothing is
  indexed: `noindex` on every response, and no SEO metadata, JSON-LD or Open Graph (ADR-0009, decision 1).
- **Games.** Each game is served from its own origin, `https://game-<game-id>.<players' host>/<version>/`, one level
  below the players' host (ADR-0010, decision 1), framed by the hub with `sandbox="allow-scripts allow-same-origin"`;
  the frame is cross-origin to the hub ([Game Contract §6](contracts/game-contract.md#6-sandbox-and-origins)). No
  platform host starts with `game-` (ADR-0010, decision 3). One `games` service serves every game; the chart's games
  Ingress names each known game's host (`knownGames`), no wildcard, so a host it does not list never reaches the
  service. DNS is one proxied wildcard record `*.<players' host>` in Cloudflare, under its free Universal SSL: no
  certificate to buy (ADR-0010, decision 4). The players' host frames only those known games: its CSP's `frame-src`
  lists each origin (decision 5). Dev uses `https://game-<game-id>.toheplay.localhost:8443`.
- **Identity.** A closed app for invited friends (ADR-0009), in our own `identity` module (ADR-0004). The model lives
  in the [identity spec](identity.md).

## Components

| Path | What | Stack (ADR-0006) |
| --- | --- | --- |
| `apps/site` | Entry zone: the closed entry page; noindex (ADR-0009) | Astro, static |
| `apps/play` | The hub: offline PWA; hosts each game in a sandboxed iframe from the game's own origin; IndexedDB first, then sync ([Play hub](play.md)) | Vite, React, React Router, Dexie, vite-plugin-pwa |
| `apps/api` | HTTP API, WebSocket rooms, jobs; one process, one replica | Hono, @hono/zod-openapi, Zod, Kysely, pg-boss, ws |
| `packages/contract` | Game Contract: manifest schema, `postMessage` protocol, versions N and N−1 ([spec](contracts/game-contract.md)) | Zod (`zod/mini`) |
| `packages/game-sdk` | The SDK a game imports | `zod/mini`, no other dependencies |
| `packages/game-ui` | The game kit: HUD, synthesised sound, haptics, theme, and a canvas kit in place of an engine (REQ-GAMES-009) | plain TS and DOM; `@toheplay/rules` |
| `packages/game-kit` | Conformance: fake hub, the production headers of game files, deterministic checks | Playwright |
| `packages/rules` | Pure rules interface and seeded RNG; runs in the browser, in API worker threads and in the kit | plain TS |
| `packages/api-client` | Typed client, generated from the checked-in OpenAPI document | generated |
| `packages/ui`, `packages/i18n` | Shared tokens, components and messages | decided by the first packet that needs them |
| `games/<id>` | `rules/` (pure), `client/` (any engine), manifest; a large game has a page of its own: [Thủ Thành](hex-defense.md) | per game |
| `deploy/compose` | Local dev dependencies | Docker Compose (ADR-0005) |
| `deploy/docker` | The images `api`, `web` (Caddy; frames only the origins of `TOHE_GAME_ORIGINS`) and `games`, one per deployable | Docker (ADR-0005) |
| `deploy/helm/toheplay` | The chart the infra team installs on k3s | Helm (ADR-0005) |

## API modules

Each module owns its Postgres schema, `tohe_<module>` (ADR-0011). Other modules reach it only through its public entry
point or through outbox events, and a dependency check in CI enforces this (ADR-0002).

| Module | Owns |
| --- | --- |
| `identity` | Who plays: profiles, devices and sessions ([identity spec](identity.md); ADR-0004, ADR-0009) |
| `catalog` | Games, versions, manifests |
| `saves` | Per-game saves and their sync ([save sync](contracts/save-sync.md)) |
| `runs` | Scores, runs, boards, ranked replay |
| `rooms` | Tables, seats, turns, bots, replays |
| `packs` | Levels and other data of games, and which of them a game offers ([packs and the Studio](packs-and-studio.md); proposed, ADR-0016) |
| `entries` | Table codes and share links |
| `telemetry` | First-party technical counters |
| `notify` | Email outbox |
| `audit` | Append-only audit log |

## Data and migrations

[ADR-0003](../decisions/0003-data-access-kysely.md) left migrations and database types to the walking skeleton (its
"Not decided here"). The skeleton's API packet settled them, accepted by the owner on 2026-12-07
([K3](../plans/m0-walking-skeleton/packets/k3-api-skeleton.md#decisions), A1–A3):

- **Schemas (ADR-0011).** Every schema the rebuild creates is `tohe_<name>`: `tohe_identity`, `tohe_saves` and
  `tohe_pgboss` today. Prod gives Tò He one database, which v1's schemas share; the prefix keeps the two apart, and the
  rebuild never reads, writes or drops a schema without it, `public` included. `schemaName('<name>')` in
  `apps/api/src/platform/schemas.ts` is the one way to name one: the migration runner, the outbox and each module's
  `db.ts` call it. `apps/api/test/schemas.int.test.ts` runs a fresh `migrate` and fails on any other schema, or on
  anything of ours in `public`.
- **Migrations (A1).** Kysely's `Migrator`, with migrations written in TypeScript. Each module migrates its own schema,
  `tohe_<module>`, and keeps its own history tables (`kysely_migration`, `kysely_migration_lock`) in that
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
a new budget. The steps by which the server would grow, and the rules that keep them open, are proposed in
[ADR-0017](../decisions/0017-grow-by-roles-and-rooms.md).

## Events and jobs

Settled by the packet that built device profiles ([K8](../plans/m0-walking-skeleton/packets/k8-device-profiles.md),
I2 and I3, accepted by the owner on 2026-12-07). The code is `apps/api/src/platform/outbox.ts` and `jobs.ts`.

- **Outbox (I2).** A module that emits events owns a `tohe_<module>.outbox` table, in the shape `outbox.ts` documents,
  and writes an event in the same transaction as the change. Event types are `<module>.<event>`, named after the
  module, not its schema; their payload types live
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
- **Jobs (I3).** pg-boss, in its own schema `tohe_pgboss` on the API's database, with its own pool of 4 connections
  `[A]` (1 in `migrate`), inside the connection budget ([Data and migrations](#data-and-migrations)). Only the `migrate`
  entry point installs or upgrades that schema, creates every queue (`partition: false`) and stores every cron schedule,
  in UTC. The API starts pg-boss with `migrate: false` and refuses to start, naming `pnpm db:migrate`, when the schema,
  a queue or a schedule is missing. A module declares its queues (`<module>.<job>`, cron) in its `index.ts` and
  registers their handlers while the app is built.

| Queue | Schedule (UTC) | Does |
| --- | --- | --- |
| `identity.retention` | daily 03:15 | Profiles unused and devices unseen for 90 days, each with its retired id and event ([identity spec](identity.md)) |
| `platform.outbox-cleanup` | daily 03:45 | Deletes outbox rows processed more than 7 days ago `[A]` |

## Environments

The decision is ADR-0005.

| Environment | Runs on | Owned by |
| --- | --- | --- |
| Local dev | Docker Compose for dependencies (project `toheplay`, no host port 5432); apps on the host | developers and agents |
| CI | GitHub Actions; Postgres through Testcontainers; the images built and run once on every PR, the chart linted and templated (`delivery`) | this repo |
| Prod | k3s, from this repo's images and Helm chart | infra team |

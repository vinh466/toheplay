---
id: ADR-0011
title: Every schema under one prefix, in the database v1 used
status: accepted
date: 2026-12-14
deciders: owner
supersedes: none (amends the migrations decision A1 of packet K3, recorded in docs/architecture/overview.md)
sources:
  - docs/architecture/overview.md
  - docs/decisions/0003-data-access-kysely.md
  - docs/plans/m0-walking-skeleton/packets/k3-api-skeleton.md
  - docs/plans/m0-walking-skeleton/log.md
---

# ADR-0011: Every schema under one prefix, in the database v1 used

## Context

- Prod gives Tò He one PostgreSQL database and role, `tohe`, limited to 10 connections (infra repository
  `vinetic-spaces/infra` at `231c654`). v1 runs in it today and its data is kept.
- v1 (repository `vinh466/tohe-play`, its `main` at `4b5700c`, read by a `scout` on 2026-12-14) creates the schemas
  `registry`, `identity`, `households`, `platform`, `progress`, `telemetry`, `rooms`, `email`, `admin`, `integrity`,
  `links`, `agents` and `studio`, and keeps `__EFMigrationsHistory` in `public`
  (`services/api/src/Tohe.Api/Infrastructure/Database/Migrations/`).
- The rebuild names each module's schema after the module (packet K3, A1): `identity`, `saves`, and `pgboss` for the
  jobs. `identity` is one of v1's, and modules to come (`rooms`, `telemetry`) are too.
- Nothing of the rebuild is deployed yet: only dev and test databases hold its schemas.

## Options

1. **A database of its own.** Clean, but prod's infra gives Tò He one database and its connection budget.
2. **Rename only the clashing schemas.** Cheap now; every new module must check v1's list, forever.
3. **One prefix for every schema of the rebuild** (chosen). One rule, no clash with v1 now or later, and v1's
   schemas stay untouched until the owner drops them.

## Decision

The owner, 2026-12-14, in chat: "dùng lại DB nhưng schema mới hoàn toàn nhé" (reuse the database, but with entirely
new schemas). The master chose option 3 and the prefix `[A]`.

1. Every schema the rebuild creates is `tohe_<name>`: `tohe_identity`, `tohe_saves`, `tohe_pgboss`. A module's schema
   is `tohe_<module>`; its migration history stays inside it.
2. The rebuild never reads, writes or drops a schema without the prefix, `public` included.
3. The existing migrations are edited in place to the new names, since no database outside dev and tests holds them.
   Dev databases are reset (`pnpm stack:reset`).
4. v1's schemas stay as they are. Dropping them is the owner's call, later.

## Consequences

- **Easier.** v2 installs beside v1's data with no clash; v1's tables can be read or exported later; a future
  module needs no check against v1's names.
- **Harder.** Names are longer in SQL and docs. A developer's existing dev database must be reset once.
- **What changes elsewhere:** the overview ("Data and migrations"), `apps/api/src/modules/README.md`, each module's
  `db.ts` and migrations, `platform/jobs.ts`, the tests and E2E checks that name a schema, the cluster check, the
  identity spec and save sync where they name a table, the development guide.

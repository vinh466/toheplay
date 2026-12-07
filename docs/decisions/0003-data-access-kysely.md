---
id: ADR-0003
title: Data access: PostgreSQL with Kysely
status: accepted
date: 2026-12-07
deciders: owner
supersedes: none
sources:
  - docs/research/2026-12-07-architecture-backbone.md
---

# ADR-0003: Data access: PostgreSQL with Kysely

## Context

- The research note (§3.4) compared three options for the data layer:
  - Drizzle with drizzle-kit: recommended, but still at 0.45 and before 1.0;
  - Kysely with hand-written migrations: the fallback;
  - Prisma 7/8: 8.0 is in RC.
- Facts from the npm registry on 2026-12-07:
  - `kysely` 0.29.9, published 2026-11-12, MIT;
  - `pg` 8.23.1, published 2026-09-30, MIT;
  - `kysely-codegen` 0.20.0, published 2026-02-16, MIT.

## Decision

- **Kysely is the query layer** (owner, 2026-12-07: "dùng luôn Kysely nhé"). It replaces the Drizzle proposal.
- **PostgreSQL is the database.** It was proposed in the research note, and the owner chose Kysely without objecting
  to it `[A]`.
- **Driver:** Kysely's built-in `PostgresDialect` on a `pg` pool `[T]`. One pool for the one API process.
- Kysely is SQL-first: queries read like the SQL they produce, which agents and reviewers can check directly.

## Not decided here

These are settled by the walking-skeleton packet, or by ADR-0002 if they change the shape:

- **Migrations.** The choice is between Kysely's `Migrator` with TypeScript migration files, and plain SQL files run by
  a small runner. Either way, migrations run automatically on deploy, never by hand (v1 PRD §16).
- **Database types.** Either generated from the migrated schema by `kysely-codegen` and checked in as a generated
  file, or written by hand.
- **Schema layout.** One Postgres schema per module is part of ADR-0002, which is still proposed.
- **Jobs.** pg-boss is still a proposal (P2 queue).

## Consequences

- **Easier:**
  - No ORM runtime or engine.
  - A stable, small API: Kysely is a query builder, not an ORM.
  - Raw SQL is available whenever it is clearer.
- **Harder:**
  - Relations, migrations and types are our code or a generated file, not a framework feature.
  - Kysely is still before 1.0, though its API has been stable `[T]`. Pin it exactly.
- **The identity decision must work with Kysely.** Both identity options in the auth research note do: our own
  module uses Kysely directly, and Better Auth's built-in adapter is Kysely (see
  [the auth research note](../research/2026-12-07-auth-options.md)).

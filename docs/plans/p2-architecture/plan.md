# P2 — Architecture and stack

## Goal

Fix the backbone (ADR-0002) and choose the stack area by area, so the walking skeleton can be built with no open
architecture question on its path.

## Scope

- In:
  - ADR-0002 and the stack ADRs below;
  - the spikes S1–S4;
  - `docs/architecture/overview.md`, once ADR-0002 is accepted;
  - Game Contract v2 (`docs/architecture/contracts/`).
- Out:
  - product scope, which is P1;
  - code beyond spikes. A spike's code is thrown away or moved into the skeleton by a packet.

## Inputs

- [Research note: architecture backbone](../../research/2026-12-07-architecture-backbone.md).
- P1 answers, where they change the order: Q-006 (MVP), Q-009 (hosting), Q-010 (third-party games).

## ADR queue

The proposals come from the research note. The owner decides each one; every ADR here is T3.

| # | Decision | Proposal | Needs first |
| --- | --- | --- | --- |
| ADR-0002 | Backbone shape | Modular monolith, static apps, games as sandboxed guests | owner review |
| next | Monorepo and toolchain | pnpm 12 + catalogs, Turborepo, TypeScript 7, Biome 2, Vitest 5, Playwright | — |
| next | Front-end frameworks | Astro (Discover) + Vite React 19 SPA (Play) | S4 |
| next | API and contract | Hono + @hono/zod-openapi + Zod 4; OpenAPI checked in | — |
| next | Data layer | Postgres, one schema per module, Drizzle (Kysely fallback), pg-boss | — |
| next | Identity | Better Auth behind our `identity` module | S2 |
| next | Rooms and rules runtime | Own runtime on `ws`; pure rules in worker threads | S3 |
| next | Offline and service worker | Dexie + own sync; Serwist | S1 |
| next | Deploy | OCI images, Docker Compose + Caddy reference | Q-009 |

## Spikes

| Spike | Question | Time box | State |
| --- | --- | --- | --- |
| S1 | In-app browsers: service worker, IndexedDB, cross-host iframe | 1 day, real devices (owner's phones) | not started |
| S2 | Better Auth against the identity model | 1 day | not started |
| S3 | Deterministic rules in browser, Node worker and kit | 1 day | not started |
| S4 | Astro + SPA vs React Router v8 on the Galaxy A55 | 0.5 day | not started |

## Done when

- ADR-0002 and every ADR in the queue is accepted or rejected.
- `docs/architecture/overview.md` describes the accepted shape.
- The walking skeleton has a packet.

## Log

See `log.md`.

---
id: ADR-0006
title: Stack baseline for the walking skeleton
status: accepted
date: 2026-12-07
deciders: owner
supersedes: none
sources:
  - docs/research/2026-12-07-architecture-backbone.md
---

# ADR-0006: Stack baseline for the walking skeleton

## Context

- The architecture research note proposed a stack area by area (§3).
- The owner reviewed that table on 2026-12-07. They changed the data layer (Kysely, ADR-0003) and the identity
  approach (ADR-0004), then approved the architecture: "kiến trúc ok nha, dùng nó để bắt đầu đi".
- `[A]` This ADR reads that approval as covering the rest of the stack table. The owner can reject any line, and the
  rejected line is superseded before the skeleton depends on it.

## Decision

| Area | Choice | Version on 2026-12-07 [npm] |
| --- | --- | --- |
| Runtime | Node.js 26 LTS (active until 2027-10-20, end of life 2029-04-30) | 26.x |
| Package manager | pnpm workspaces with catalogs, so every package pins the same versions | pnpm 12.26 |
| Task runner | Turborepo | turbo 2.11 |
| Language | TypeScript, strict, erasable syntax only (so Node can strip types) | typescript 7.0 |
| Lint and format | Biome | 2.6 |
| Unit and integration tests | Vitest; Postgres tests on Testcontainers (throwaway databases only) | vitest 5.1 |
| End-to-end tests | Playwright | 1.65 |
| HTTP API | Hono on `@hono/node-server`, routes defined with `@hono/zod-openapi` | hono 4.13 |
| Validation | Zod 4 everywhere; `zod/mini` inside the game SDK | zod 4.6 |
| API contract | Generated OpenAPI document, checked in; the typed client in `packages/api-client` is generated from it | — |
| Data | PostgreSQL + Kysely (ADR-0003) | kysely 0.29 |
| Jobs | pg-boss, on the same Postgres | 12.41 |
| Realtime rooms | Our own room runtime on `ws` through `@hono/node-ws`, in the API process | ws 8.23 |
| Game rules on the server | Pure TypeScript rules in Node `worker_threads` with a time limit; first-party only (Q-010) | built in |
| Discover zone (`apps/site`) | Astro, static output | astro 7.4 |
| Play zone (`apps/play`) | Vite + React SPA, with React Router in data (non-framework) mode | vite 8.4, react 19.3, react-router 8.5 |
| Offline storage | Dexie on IndexedDB, plus our own sync protocol | dexie 4.4 |
| Service worker | `vite-plugin-pwa` (Workbox) | 2.0 |
| Logging | pino | 10.4 |

### Changes from the research note

1. **The service worker changes from Serwist to `vite-plugin-pwa`.**
   - The note's worry was a "freeze" notice, but that came from a secondary source, and version 2.0.0 shipped on
     2026-10-03.
   - Weekly downloads: about 8.2M for `vite-plugin-pwa` against 46k for `@serwist/vite`.
   - The owner prefers widely used community libraries (ADR-0004).
2. **Spike S4 (Astro + SPA against React Router framework mode) becomes a budget check in the walking skeleton.** The
   skeleton measures JS shipped and first paint for one Discover page and for `/play`.

### Rules

- **Versions live in the pnpm catalog.**
  - A new dependency outside this table is a T3 change (v1 PRD §17 stop rules).
  - A version bump is a `chore`.
- **Not in the baseline yet:** i18n, styling and design tokens, and observability beyond logs. Each is decided when
  the first packet needs it.

## Consequences

- Every skeleton packet can name its libraries without reopening the stack.
- Two front-end apps (Astro and Vite React) share `packages/ui` and `packages/i18n`.
- TypeScript 7's programmatic API lands only in 7.1 [V]. A tool that needs it may require `typescript` 6 alongside
  for that tool. The toolchain packet checks this.

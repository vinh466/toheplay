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
| `saves` | Per-game saves and their sync |
| `runs` | Scores, runs, boards, ranked replay |
| `rooms` | Tables, seats, turns, bots, replays |
| `entries` | Table codes and share links |
| `telemetry` | First-party technical counters |
| `notify` | Email outbox |
| `audit` | Append-only audit log |

## Environments

The decision is ADR-0005.

| Environment | Runs on | Owned by |
| --- | --- | --- |
| Local dev | Docker Compose for dependencies (project `toheplay`, no host port 5432); apps on the host | developers and agents |
| CI | GitHub Actions; Postgres through Testcontainers | this repo |
| Prod | k3s, from this repo's images and Helm chart | infra team |

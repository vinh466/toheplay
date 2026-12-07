---
id: ADR-0002
title: Architecture backbone: modular monolith with games as sandboxed guests
status: accepted
date: 2026-12-07
deciders: owner
supersedes: none
sources:
  - docs/research/2026-12-07-architecture-backbone.md
  - archive/v1/tohe-PRD.md
---

# ADR-0002: Architecture backbone: modular monolith with games as sandboxed guests

## Context

- The owner wants a solid backbone first, then growth step by step, on full-stack Node.js / TypeScript (owner,
  2026-12-07).
- The forces are the ten constraints C1–C10 in
  [the research note](../research/2026-12-07-architecture-backbone.md#1-what-constrains-the-architecture). In short:
  - games are guests on their own host;
  - offline first;
  - deterministic rules on the server;
  - versioned contracts;
  - layered identity;
  - separate trust boundaries;
  - one instance;
  - a weak phone;
  - two zones on the players' host;
  - turn-based rooms.
- P1 has not decided scope yet. This ADR fixes only the shape, which must carry every v1 area whatever P1 keeps.
  Library choices are separate ADRs (see the P2 plan).

## Options

1. **Modular monolith + static apps + sandboxed game builds** (recommended in the research note, §3.1).
2. Microservices: ruled out by the one-instance ceiling and by one owner's ops budget.
3. One full-stack framework for everything: mixes the indexed and non-indexed zones, the offline SPA, the API and
   WebSockets, and fits the separate games host poorly.

## Decision

Accepted by the owner on 2026-12-07: "kiến trúc ok nha, dùng nó để bắt đầu đi".

### Shape

```text
            ┌───────────────────────── players' host ──────────────────────────┐
 browser ──►│ /          Discover: static, indexed       (apps/site)           │
            │ /play …    Play: offline SPA, PWA          (apps/play)           │
            │ /api  /ws  API + rooms, one Node process   (apps/api) ──► Postgres│
            └────────────────────────────────────────────────────────────────────┘
                 │ iframe (sandbox) + postMessage (Game Contract)
            ┌────▼──────────── games. host ────────────┐
            │ /<game-id>/<version>/  static, immutable │   no session, own CSP
            └──────────────────────────────────────────┘
 later:     console. (apps/console)    studio. (apps/studio)    own sign-in each
```

### Repository layout

```text
apps/
  site/       Discover zone: public game pages, SEO metadata checked at build time
  play/       Play zone: the hub, an offline PWA; hosts games in sandboxed iframes
  api/        The one server process: HTTP API, WebSocket rooms, jobs
  console/    Staff console (later)
  studio/     Asset Studio (later)
packages/
  contract/   Game Contract: manifest schema, postMessage protocol, versions N and N−1
  game-sdk/   The tiny SDK a game imports (no dependencies outside contract)
  game-kit/   Conformance: fake hub, production CSP, deterministic checks
  rules/      The pure rules interface and seeded RNG, shared by browser, server and kit
  api-client/ Generated from the API's OpenAPI document
  ui/         Design tokens and shared components
  i18n/       Messages, Vietnamese first, English second
games/
  <game-id>/  rules/ (pure TS), client/ (any engine), manifest; spec in docs/product/games/
```

### Rules that make the backbone hold

1. **Modules inside `apps/api` are bounded contexts.**
   - Modules: `identity`, `catalog`, `saves`, `runs` (scores, boards, ranked), `rooms`, `entries`, `telemetry`,
     `notify`, `audit`, and later `studio` and `console`.
   - Each owns its Postgres schema.
   - A module reads another only through that module's public entry point, and never touches its tables.
   - Modules react to each other through domain events in an outbox table.
   - A dependency check in CI enforces all of this.
2. **Contracts are artefacts.**
   - The Game Contract schemas and the API's OpenAPI document are checked into the repo.
   - A change to either shows in the diff and is a T3 change.
   - Contract changes are additive first: add the new shape, ship the hub, then remove the old one.
3. **Games never reach the server.**
   - Only the hub calls the API, on a game's behalf, and only for capabilities the manifest declares.
   - The games host serves static files with no cookies.
4. **Game rules are pure.**
   - A game's `rules/` imports nothing with I/O, DOM, time or randomness except through the `rules` interface.
   - The same code runs:
     - in the browser, for offline play and bots;
     - in the API, in a worker thread, for refereeing rooms and replaying ranked runs;
     - in the kit.
5. **The device is the first database.**
   - The Play app writes to IndexedDB first.
   - Sync is a small protocol owned by the `saves` and `runs` modules, never a network call in the play path.
6. **One deployable per trust boundary.**
   - A new host or a new deployable needs an ADR.
   - Scale stays at one API instance until an ADR says otherwise.

### Growth path

Each step adds modules and apps without changing the shape:

1. **Walking skeleton**, the thinnest slice that crosses every boundary:
   - one Discover page;
   - `/play`, loading one minimal game from `games.` in an iframe;
   - the handshake, then `save()` offline;
   - sync to the API and Postgres as a device profile.
   - It also brings CI, the conformance kit and a deploy.
2. Then whatever P1 orders. For example:
   - accounts and sync across devices;
   - runs and boards, with ranked replay;
   - rooms;
   - the console and the Studio.

## Consequences

- **Easier:**
  - Every later area has a home: a module, an app or a package.
  - Agents work in narrow, enforceable paths.
  - The single process keeps ops small.
  - Pure rules give determinism, bots and replays from one source.
- **Harder:**
  - Two front-end apps share `ui` and `i18n`.
  - Module boundaries need a check, not discipline.
  - Game authors must split pure rules from the client.
- **Follow-up ADRs** (P2 queue), each after its spike where listed:
  - monorepo and toolchain;
  - front-end frameworks (S4);
  - API framework and contract format;
  - data layer and migrations;
  - identity (S2);
  - room runtime (S3);
  - offline storage and service worker (S1);
  - deploy.

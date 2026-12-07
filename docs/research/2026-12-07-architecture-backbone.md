---
id: RES-2026-12-07-architecture-backbone
title: Architecture backbone and Node/TS stack for the rebuild
status: draft
date: 2026-12-07
sources:
  - archive/v1/tohe-PRD.md
  - https://registry.npmjs.org (queried 2026-12-07)
  - https://raw.githubusercontent.com/nodejs/Release/main/schedule.json (fetched 2026-12-07)
---

# Architecture backbone and Node/TS stack for the rebuild

- **Depth:** R2. Four R3 spikes are proposed at the end.
- **Asked for:** owner, 2026-12-07: "từ PRD cái nhìn toàn cảnh ... research ra kiến trúc tiếp theo phù hợp để ta bắt
  đầu từ đầu làm xương sống vững chắc sau đó là mở rộng dần". Feeds ADR-0002 and the P2 plan.
- **Method:**
  - A scout extracted the architecture-relevant requirements from the v1 PRD, with line numbers.
  - Two scouts searched the web for the backend and the frontend stacks.
  - The master checked package versions, dates and licences against the npm registry, and Node's schedule against
    `nodejs/Release`, both on 2026-12-07.
- **Source tags:**
  - **[npm]:** checked against the registry.
  - **[V]:** an official page, read through a scout.
  - **[S]:** a secondary source.
  - **[T]:** model knowledge (cutoff June 2026), not re-checked. Verify a [T] item before it goes into an ADR.

## 1. What constrains the architecture

From the v1 PRD. Line numbers point into `archive/v1/tohe-PRD.md`. Whether each requirement survives is decided in P1;
the backbone must be able to carry all of them.

1. **Games are guests on their own host.**
   - A game is a static, immutable, versioned build on a separate sandboxed host with no session.
   - It reaches the platform only through the hub over `postMessage`, under a strict CSP.
   - It declares its capabilities, and the platform rejects anything undeclared. (L143–155, L501–538)
2. **Offline first.**
   - Saves and scores are written on the device first, and play continues with the API down. (L89–90, L244, L746)
   - Sync rules (L273–282):
     - pull before a game, waiting at most 2.5 s;
     - a save not yet pushed is never overwritten;
     - every run is stored, so runs never conflict;
     - 64 KB per game by default, up to 1 MB if the game declares it.
3. **Determinism on the server.**
   - Ranked runs: the server deals the seed and replays the moves. (L482)
   - Rooms: the server referees with the game's own pure rules module. (L434–435)
   - So a game's rules must run unchanged in the browser, in Node and under the conformance kit, with
     `Math.random` and `Date.now` forbidden. (L555–570)
4. **Contract versioning.**
   - The protocol is an integer, and the hub supports N and N−1. (L576–577)
   - API changes must not break a hub that phones still have cached. (L579–580)
5. **Layered identity.** (L126–139, L319–393)
   - Device profile → `named` → account, with migration and aliases.
   - Profiles belong to accounts.
   - Two step-up levels.
   - Security stamp checked every 5 minutes.
   - No account discovery, timing included.
   - OAuth linked by subject, never by email.
6. **Separate trust boundaries.**
   - `console.` (TOTP, 12 h sessions) and `studio.` have their own sign-in.
   - Audit logs cannot be changed. (L150–151, L370–377, L683–702)
7. **Scale ceiling.**
   - One API instance. (L111)
   - Self-hostable from prebuilt images. (L733–734)
8. **Weak phone.** (L268–269, L962, L1041–1049)
   - Reference device: Galaxy A55 on Samsung Internet.
   - The skeleton paints before any script, and the session call times out after 3 s.
   - DOM/CSS games run 225–345 KB, against 1.4 MB for Phaser alone.
9. **Two zones on one host.** (L198–227)
   - *Discover* is indexed, with strict metadata checked at build time.
   - *Play* is not indexed.
10. **Turn-based realtime only.** (L109, L432–463)
    - Seats, bots, reconnect, timers, spectators, preset reactions.
    - Rooms close after 30 minutes idle.

## 2. Facts: platform and packages

### Runtime

| Item | Fact | Source |
| --- | --- | --- |
| Node 26 "Lithium" | Active LTS since 2026-10-28; maintenance from 2027-10-20; end of life 2029-04-30 | [V] nodejs/Release schedule.json |
| Node 24 "Krypton" | Maintenance LTS since 2026-10-20; end of life 2028-04-30 | same |
| Node 27+ | One major release a year from v27 | [V] nodejs.org/en/about/previous-releases |
| Type stripping | Stable and on by default; erasable syntax only; not inside `node_modules` | [V] nodejs.org/api/typescript |

### Backend

All are MIT unless noted, from [npm] on 2026-12-07.

| Package | Latest | Published | Note |
| --- | --- | --- | --- |
| hono | 4.13.23 | 2026-11-26 | Plus `@hono/node-server` 2.1.11 and `@hono/zod-openapi` 1.6.4 (2026-12-04) |
| fastify | 5.12.8 | 2026-11-02 | |
| @nestjs/core | 12.6.3 | 2026-11-26 | |
| express | 5.3.0 | 2026-10-09 | |
| @trpc/server | 11.36.7 | 2026-12-07 | Needs an adapter for OpenAPI [T] |
| @orpc/server | 1.17.3 | 2026-12-01 | OpenAPI built in [T] |
| @ts-rest/core | 3.52.1 | 2025-03-04 | No release for 21 months |
| zod | 4.6.7 | 2026-10-12 | Zod 4 stable [V] zod.dev/v4 |
| valibot | 1.6.0 | 2026-12-04 | |
| drizzle-orm | 0.45.4 | 2026-10-08 | Apache-2.0; still before 1.0 |
| kysely | 0.29.9 | 2026-11-12 | Before 1.0 |
| prisma | 8.0.0-rc.40 | 2026-12-04 | Apache-2.0. Prisma 7 (2025-11-19) dropped the Rust engine [V] prisma.io blog |
| better-auth | 1.7.30 | 2026-12-07 | Auth.js is now under the Better Auth team, security fixes only [V] next-auth #13252 |
| lucia | — | — | Deprecated; now a learning resource [V] github.com/lucia-auth/lucia |
| arctic | 3.7.0 | 2025-05-21 | OAuth clients; no release for 18 months |
| @simplewebauthn/server | 14.1.0 | 2026-11-06 | Passkeys |
| ws | 8.23.1 | 2026-11-27 | |
| socket.io | 4.8.4 | 2026-09-25 | |
| colyseus | 0.18.12 | 2026-11-07 | Before 1.0; has its own state-sync model |
| pg-boss | 12.41.0 | 2026-12-04 | Jobs on Postgres, no Redis |
| graphile-worker | 0.18.1 | 2026-12-02 | Jobs on Postgres |
| bullmq | 6.7.13 | 2026-12-06 | Needs Redis |
| postgres (porsager) | 4.2.0 | 2026-11-29 | Unlicense |
| vitest | 5.1.2 | 2026-11-25 | |
| @playwright/test | 1.65.2 | 2026-12-01 | Apache-2.0 |
| @testcontainers/postgresql | 12.2.2 | 2026-11-19 | |
| pino | 10.4.0 | 2026-10-02 | |
| @opentelemetry/sdk-node | 0.302.0 | 2026-12-02 | Apache-2.0; still 0.x |

### Frontend, PWA and games

All are MIT unless noted, from [npm] on 2026-12-07.

| Package | Latest | Published | Note |
| --- | --- | --- | --- |
| react | 19.3.1 | 2026-10-14 | React 19.3 adds View Transitions; React Compiler 1.0 shipped 2025-10-07 [V] react.dev |
| react-router | 8.5.3 | 2026-11-24 | v8 (2026-06-17) drops `react-router-dom`; framework mode does SSR and prerendering [V] |
| @tanstack/react-start | 1.170.1 | 2026-12-05 | 1.0 stable on 2026-10-13 [V] tanstack.com/blog |
| next | 16.5.0 | 2026-12-02 | |
| astro | 7.4.14 | 2026-12-01 | Astro 6 made the CSP API stable [V] astro.build/blog/astro-6 |
| vite | 8.4.1 | 2026-12-02 | Rolldown built in since 8.0 [V] vite.dev |
| vite-plus | 1.9.0 | 2026-12-03 | Vite, Vitest, Oxlint, Oxfmt and a task runner in one tool; VoidZero is now part of Cloudflare [V] blog.cloudflare.com |
| vite-plugin-pwa | 2.0.0 | 2026-10-03 | Possible freeze notice (#933) [S], not verified |
| @serwist/vite | 9.6.0 | 2026-11-25 | Maintained fork of Workbox [S] |
| workbox-build | 7.4.1 | 2026-05-04 | Described as stalled [S] |
| dexie | 4.4.7 | 2026-10-19 | Apache-2.0; IndexedDB wrapper |
| @inlang/paraglide-js | 3.5.0 | 2026-12-05 | Compiled, tree-shakable messages [T] |
| tailwindcss | 4.3.5 | 2026-11-06 | CSS-first; tokens as CSS variables |
| phaser | 4.2.1 | 2026-07-09 | Phaser 4.0 (2026-04-10) has a new renderer; most new features are WebGL only [V] |
| pixi.js | 8.23.0 | 2026-11-11 | |
| penpal | 8.0.1 | 2026-08-14 | Promise RPC over `postMessage` that checks the origin |
| pnpm | 12.26.0 | 2026-12-02 | pnpm 11 turned on supply-chain defaults, such as a minimum release age [V] pnpm.io |
| turbo | 2.11.14 | 2026-12-06 | |
| typescript | 7.0.2 | 2026-07-08 | Apache-2.0. The native Go compiler; the full programmatic API comes in 7.1 [V] devblogs.microsoft.com |
| oxlint | 1.97.0 | 2026-12-07 | |
| @biomejs/biome | 2.6.10 | 2026-12-03 | MIT or Apache-2.0 |

### Unknowns that need devices, not docs

- **In-app browsers.** No source was found for service worker and IndexedDB support inside Zalo, Messenger or the
  Facebook in-app browser.
  - `[T]` On iOS they use WKWebView, where service workers are limited.
  - `[T]` On Android they use System WebView, where service workers usually work but install is not offered.
- **iOS storage** [S] firt.dev, swoff docs:
  - Script-written storage outside an installed app can be evicted after about 7 days without use.
  - Safari and the installed app have separate storage.
  - Web Push works only for an installed app.

## 3. Options and recommendations

The recommendations are the master's judgement and need the owner's decision; each becomes an ADR in P2. "Why"
cites the constraints in §1.

### 3.1 Overall shape

| Option | For | Against |
| --- | --- | --- |
| **A. Modular monolith + static game builds** | Fits one instance (C7). One deploy and one database. Modules can be split later. Agents get clear seams. | Boundaries need lint enforcement or they erode. |
| B. Microservices | Independent scaling | Contradicts C7. Ops cost for one owner. |
| C. Full-stack framework only (e.g. Next) | One tool | Mixes the Discover zone, the Play SPA and the API. WebSockets and the separate games host fit poorly. |

**Recommendation: A.** One Node process serves the API and the WebSocket rooms. Postgres has one schema per module.
The public pages, the app and the games are static builds behind a reverse proxy.

### 3.2 Players' host: Discover and Play

| Option | For | Against |
| --- | --- | --- |
| **A. Astro for Discover + Vite React SPA (PWA) for Play** | Matches the two zones (C9). Discover ships almost no JS; checks can run at build time; CSP API. Play is a pure offline SPA (C2). | Two apps, but they share `ui` and `i18n`. |
| B. React Router v8 framework mode, one app | One router; prerenders Discover. | Discover pages still ship the React runtime. Mixing SSR and offline SPA concerns in one app. |
| C. TanStack Start 1.x | Type-safe routing and server functions | Stable for only 2 months; server functions duplicate the API layer. |

**Recommendation: A**, with React 19.3 in the SPA. Spike S4 measures A against B on the weak phone before the ADR.

### 3.3 API and contract

| Option | For | Against |
| --- | --- | --- |
| **A. Hono + @hono/zod-openapi + Zod 4** | Web-standard Request/Response. OpenAPI spec for agents and other clients. Typed RPC client. Small. All active (2026-11/12). | Smaller plugin ecosystem than Fastify. |
| B. Fastify + type provider + OpenAPI plugin | Mature, fast, plugins | More ceremony; Node-specific. |
| C. NestJS | Structure out of the box | Heavy. Decorators clash with type stripping (not erasable syntax). |
| D. tRPC / oRPC | End-to-end types | tRPC has no native OpenAPI [T]. The contract lives in code instead of a spec. |

**Recommendation: A.**
- One validator, Zod 4, everywhere: API, manifest, `postMessage` protocol.
- `zod/mini` inside the game SDK, to keep it small.
- The OpenAPI document is generated and checked into the repo, so contract changes show up in diffs (C4).

### 3.4 Data and jobs

| Option | For | Against |
| --- | --- | --- |
| **A. PostgreSQL + Drizzle + drizzle-kit migrations** | Schema in TS that agents can read. Generated SQL migrations. | Before 1.0 (0.45); expect API churn. |
| B. PostgreSQL + Kysely + hand-written SQL migrations | SQL-first, stable API, no codegen | More hand-written code for migrations and types. |
| C. Prisma 7/8 | Mature tooling | 8.0 is in RC now. Heavier. Its own schema language. |

**Recommendation: A**, with Drizzle pinned exactly, and Kysely as the fallback if 1.0 brings breaking churn.

**Decided:** Kysely (owner, 2026-12-07), see ADR-0003.
- Jobs: **pg-boss**, so no Redis. It carries the email outbox, retention cleanup and roll-ups.
- Domain events between modules go through an outbox table.

### 3.5 Identity

| Option | For | Against |
| --- | --- | --- |
| **A. Better Auth for accounts, sessions, OAuth and TOTP; own `identity` module for device profiles, profiles, PIN step-up and public IDs** | Active (1.7.30, today). Has email OTP, OAuth, TOTP and passkeys. Auth.js and Lucia point new projects to it. | Its model must fit C5: linking by subject, security stamp, step-up, no-discovery timing. Unproven here. |
| B. Own sessions with `@oslojs` + `arctic` + SimpleWebAuthn | Full control; the model maps 1:1 to the spec. | More security-critical code to own. `arctic` has had no release for 18 months. |

**Recommendation: A, behind our own `identity` interface**, so B stays possible. Spike S2 decides.

**Superseded** by [the auth research note](2026-12-07-auth-options.md), which the owner asked for on 2026-12-07.
It found that `arctic` and most of `@oslojs/*` are now deprecated, and it recommends our own module on maintained
primitives.

### 3.6 Rooms and determinism

| Option | For | Against |
| --- | --- | --- |
| **A. Own room runtime on `ws` in the API process** | Turn-based rooms are small. Full control of replays, seeds, bots and timers (C3, C10). One process (C7). | We own reconnection and backpressure. |
| B. Colyseus 0.18 | Rooms, matchmaking and reconnection built in | Before 1.0. Its state-sync model overlaps our "game owns the table". Another runtime to learn. |

**Recommendation: A.**
- `packages/rules` defines the pure rules interface: `init(seed)`, `apply(state, move)`, `view(state, seat)`, `bot(state, level)`.
- Game rules are plain TypeScript with no DOM, run in Node `worker_threads` with a time limit.
- Rules are first-party code only until Q-010 is answered, because `node:vm` is not a security boundary [T].

### 3.7 Offline and sync on the client

**Recommendation:**
- Dexie (IndexedDB) for saves, runs and the push queue, plus our own small sync protocol, which matches C2 exactly.
- No local-first engine (Zero, ElectricSQL, PowerSync) yet: they solve general sync, while ours is a small set of
  append-only and last-writer rules.
- Service worker: **Serwist** (`@serwist/vite`) unless spike S1 shows the in-app browsers need something else.
- The game must stay playable without a service worker.

### 3.8 Monorepo and tooling

**Recommendation:**
- **pnpm 12 workspaces with catalogs**, so every app pins the same versions.
- **Turborepo** for task caching.
- **TypeScript 7** `tsc` with project references.
- **Vitest 5**, **Playwright** and **Testcontainers** Postgres. Tests get throwaway databases, never a running stack.
- **Biome 2** for linting and formatting in one tool.
- Module boundaries enforced by a dependency rule check (`[T]` dependency-cruiser), so modules talk only through
  each other's public entry points.
- Alternative: Vite+ 1.x bundles the toolchain. It is newer and comes from a single vendor. Re-evaluate at P3.

### 3.9 Deploy

**Recommendation:**
- One OCI image per deployable (`api`, `web` static, `games` static).
- Docker Compose with Caddy as the reference deploy for self-hosters (C7).
- Hosts:
  - the players' host serves `/` (Discover), `/play` (SPA), `/api` and `/ws`;
  - `games.` serves static builds with their own CSP;
  - `console.` and `studio.` come later.
- Where prod runs is Q-009.

## 4. Proposed spikes (R3)

| Spike | Question | Time box |
| --- | --- | --- |
| S1 | In-app browsers (Zalo, Messenger, Facebook) on Android and iPhone: do the service worker, IndexedDB and the cross-host iframe with `postMessage` work? Dropped by the owner on 2026-12-07 ("ko cần làm"). | 1 day, real devices |
| S2 | Can Better Auth carry linking by subject, the security stamp, step-up, no-discovery timing, and device profiles that move into an account? | 1 day |
| S3 | Can a rules module run unchanged in the browser, in a Node worker and under the kit, replaying 1,000 moves deterministically with `Math.random` and `Date.now` throwing? | 1 day |
| S4 | Astro + SPA against React Router v8 on the Galaxy A55: JS shipped and time to first paint for a Discover page and for `/play` | 0.5 day |

## Recommendation

Adopt the shape in ADR-0002 (modular monolith, static apps, games as sandboxed guests, contract-first). Then decide the
stack area by area in the P2 ADR queue, each after its spike where one is listed.

Confidence:
- **High:** the shape and the room runtime. Both follow directly from C1–C10.
- **Medium:** Hono, Drizzle and Astro + SPA. Each has a sound alternative.
- **Low until S2:** Better Auth.

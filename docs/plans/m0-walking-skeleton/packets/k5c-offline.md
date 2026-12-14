# Packet K5c: Offline game files and an installable hub

- **Milestone:** M0, the walking skeleton (not part of M0's proof; the plan lists it apart).
- **Tier:** T2. One point is T3: O7, which makes "plays offline after one online load" a conformance check every
  game must pass (a Game Contract rule). The owner said yes on 2026-12-13: "Bắt buộc" (required).
- **Worker:** `builder`, effort high (service workers, caching rules, parts that must fit across the hub, SDK and
  kit). A `reviewer` at effort high reads the diff.
- **Depends on:** K5a (merged, PR #21); [ADR-0008](../../../decisions/0008-one-origin-per-game.md) decision 3.
  It may run alongside K8b: it changes no file under `apps/api/`, and no dependency.

## Goal

A game opened once plays and saves offline, and the hub opens offline, in Chromium and WebKit (v1 PRD §5.5;
[Q-024](../../../questions.md#q-024-how-does-a-game-opened-once-play-offline)). The hub can be installed as a web
app. Today a game plays online and saves offline: the hub has no service worker, and a game's files come only from
the HTTP cache, which WebKit does not use offline (the
[offline note](../../../research/2026-12-07-offline-game-files.md), §4 row 1o).

## Read first

- `AGENTS.md`; ADR-0008 (decisions 2, 3, 5, 7); the offline note (§4 row B is the approach, §5 its costs).
- `docs/architecture/contracts/game-contract.md` §6, §7 and §11 ("may": a game's own files in Cache Storage);
  `docs/architecture/play.md`; `docs/guides/development.md` ("Play", "Conformance").
- The code: `apps/play` (the router, `scripts/hub-games.ts`, `scripts/check-dist.ts`, `e2e/`),
  `packages/game-sdk`, `packages/game-kit` (`src/headers.ts`, `src/server.ts`, `conformance/`), `games/hello`.

## Decisions

Proposed by the master (2026-12-13) under the owner's rule "cứ tự quyết định các giả định tốt sạch rẻ ổn định và
tự làm đi"; they follow ADR-0008.

| # | Point | Decision | Why |
| --- | --- | --- | --- |
| O1 | No new dependency | The service workers are written by hand. No Workbox, no `vite-plugin-pwa` `[A]` | Each worker is a short precache plus a fetch handler; a library adds a lockfile turn and more than we use |
| O2 | The hub's worker | `apps/play` builds `/play/sw.js`, scope `/play/`. On install it precaches every file of the hub's build (a list the build writes into the worker, with a content hash in the cache name). It answers `/play/**` navigations with the cached `index.html` and assets from the cache; it never handles `/api/**`, `/ws`, `/` or any other host. On activate it deletes the hub's older caches | The hub must open offline before any game can (note §3). A cache named by build hash updates atomically |
| O3 | Hub updates | A new worker waits; the hub takes it on the next start, never in the middle of a session (no `skipWaiting` while a game runs) `[A]` | A session must not change code under a running game |
| O4 | The game's worker | `packages/game-sdk` ships a default worker and a build step, `tohe-game-sw <dist>`, that writes `sw.js` and the list of the build's files into `dist/`. `games/hello`'s `build` runs it. The worker's scope is the game's version folder (`/<version>/`); it precaches the listed files on install, serves them cache-first, and sends anything else to the network. Its cache is named by the version and the build hash | ADR-0008 decision 3: the SDK provides a default. The folder is immutable, so cache-first is safe |
| O5 | Registration | The SDK registers `./sw.js` after `init`, only when the page is online and `navigator.serviceWorker` exists; a failure is reported to the hub as a non-fatal fact (no `error`) | The first visit is online by definition; registering after `init` keeps the handshake fast |
| O6 | Old versions | A version's worker deletes only caches of its own version that have another build hash. Caches of older versions stay until the browser evicts them `[A]`. A clean-up across versions is an open question | One worker cannot know which other versions are still live (N and N−1, contract §7) |
| O7 | The kit (T3) | A new check, "plays offline after one online load": the kit loads the game online, waits for its worker, goes offline (`context.setOffline(true)`), opens the hub page again, and expects the handshake and a save. Every game must pass it. The self-test gets a fixture without a worker, which fails exactly this check | v1 PRD §5.5 promises it at MVP; a rule no check enforces drifts. The owner, 2026-12-13: "Bắt buộc" (required). It adds a rule to the Game Contract (§11) |
| O8 | Headers | The games host serves `sw.js` with `Cache-Control: no-cache` and the rest as today; no `Service-Worker-Allowed` (the scope is the worker's own folder) | A worker script is checked for updates; the version folder stays immutable |
| O9 | Install | `apps/play` ships a web app manifest (`name` "Tò He", `start_url` `/play`, `scope` `/play/`, `display` `standalone`) and icons generated at build time by a script with no dependency: 192 and 512 px PNG, and a 180 px `apple-touch-icon`. Placeholder art `[A]` | Install needs a manifest and icons; real art is the owner's later |
| O10 | The iPhone | The measurement on a real iPhone moves after K9 (a deployed host with a real certificate). This packet proves Chromium and WebKit in CI only | A phone cannot trust the dev stack's local certificate without setup the owner should not need |

**Changed while building** (2026-12-13; the builder found them, the master accepted them in review):

- **O9.** `start_url` is `/play/`, not `/play`. A start URL outside the manifest's scope (`/play/`) makes browsers drop
  the scope. The hub's worker has the same scope, so `/play` without a slash is not served offline.
- **O5.** A registration that fails is a console warning in the game only, not a fact sent to the hub: protocol 1 has
  no message for it, and adding one is a contract change outside this packet `[A]`.

## Scope

**In:**

1. The hub's worker (O2, O3), its registration in `apps/play`, the manifest and icons (O9), and `check-dist.ts`
   checks that the worker lists every built file and nothing else.
2. The game's worker and build step in `packages/game-sdk` (O4, O5, O6), with unit tests of the list it writes and of
   the worker's fetch rule (a fake `caches` and `fetch` are fine).
3. `games/hello` builds with the worker.
4. `packages/game-kit`: `sw.js` headers (O8), the offline check and its self-test fixture (O7), and the storage check
   still passing a game whose worker caches only its own built files.
5. E2E in `apps/play`, Chromium and WebKit: after one online visit to `/play/hello`, go offline, open a new page:
   the hub opens, `hello` starts, a tap is saved to IndexedDB. A second test does the same after closing and
   reopening the browser context with the same storage.
6. Docs: the Game Contract (§7 or §11: the worker the SDK provides, and the offline rule);
   `docs/architecture/play.md` (a section "Offline"); `docs/guides/development.md` ("Play", "Conformance").

**Out:**

- The measurement on a real iPhone (O10, after K9).
- Clean-up of other versions' caches (O6).
- Any change under `apps/api/`, `apps/site/`, or to dependencies and the lockfile.
- Sync, the entry flow and the profile screen (K5b).

## Paths you may change

`apps/play/**`, `packages/game-sdk/**`, `packages/game-kit/**`, `games/hello/**`,
`docs/architecture/contracts/game-contract.md`, `docs/architecture/play.md`, `docs/guides/development.md` (the
"Play" and "Conformance" sections only), `turbo.json`, root `package.json` (scripts only).

## Done when

- `pnpm verify`, `pnpm conformance` and `pnpm e2e` pass on Node 26, in Chromium and WebKit (both run on this machine).
- The self-test shows the fixture without a worker failing exactly "plays offline after one online load".
- `apps/play`'s build fails `check-dist` when the worker's list misses a built file (a test proves it).
- `git diff pnpm-lock.yaml` is empty; nothing changes under `apps/api/` or `apps/site/`.

## Constraints

- No `sudo`; no other Compose project; no dev-stack run unless needed, and then only `pnpm stack:*` with a
  `stack:reset` at the end (K8b may use the stack at the same time: if `pnpm stack:up` finds it running, do not
  touch it and skip the stack run).
- Never weaken a check. Do not commit.

## Report

- Files changed, grouped; every `[A]` taken; the tails of the checks; the WebKit results named apart.
- What the worker caches for `hello`, with sizes.
- Anything in this packet that proved wrong.

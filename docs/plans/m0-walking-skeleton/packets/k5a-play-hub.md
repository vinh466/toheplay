# Packet K5a: Play hub

- **Milestone:** M0, the walking skeleton.
- **Tier:** T2 (rule of 2026-12-13): a `reviewer` at effort high read this packet and the master took every finding;
  the owner sees it in the pull request. The owner accepted the T3 points below on 2026-12-13 ("D5 yes"); the
  Decisions table is their record:
  - **H5**: the session moves to a `MessagePort` (a contract change; the choice itself is Q-023, already accepted);
  - **H9**: a new SDK error code, `save-timeout` (a contract change, additive);
  - **H10**: the data schema the Play app keeps on the device;
  - **H1**: two type-only dependencies outside ADR-0006 (`@types/react`, `@types/react-dom`).

  H10 was then changed the same day by [ADR-0009](../../../decisions/0009-private-app-for-friends.md) (a device holds
  one profile); the H10 below is the changed one. H3, H4, H15, H16 and the new H19 follow
  [ADR-0008](../../../decisions/0008-one-origin-per-game.md) (one origin per game), accepted by the owner on
  2026-12-13.
- **Worker:** `builder`, effort high (a contract change that the hub, the SDK and the kit must fit, and the device's
  first database).
- **Depends on:**
  - K4 merged (it is);
  - K10 merged (it is): K5a uses its games server and headers, and updates its fake hub and checks (H5, H15, H19);
  - K11 merged (it is), and `save-sync.md` accepted by the owner on 2026-12-13: K5a builds the hub's side of its §7;
  - ADR-0008 accepted on 2026-12-13: Q-024 is answered with option 3, under the players' domain (the §5.5 verdict in
    `docs/plans/p1-product-reframe/log.md` asked for that answer before K5 starts).
  - Not on K8. It adds dependencies, so it takes a turn in the lockfile queue.

## Goal

`apps/play`, the Play zone: a React SPA at `/play/<gameId>` that loads a game from its own origin in a sandboxed
iframe, runs the protocol 1 session over a `MessagePort`, and keeps saves on the device. It uses Dexie, offline first:
a save is written on the device and answered, and nothing waits for the network. It runs one session per game across
tabs, pauses and resumes the game, and restarts it when its save changes underneath. With it, the SDK moves to the
port and its `save()` always settles. Done, `games/hello` plays from `/play/hello`, loaded online, and its saves
survive a reload with the API off. Sync with the server is K5b; offline game files and install are K5c.

## Read first

- `AGENTS.md`, `docs/guides/development.md` (sections "Local stack", "Hosts and ports", "Watchers", "Conformance").
- ADR-0002 (the shape; rules 2, 3 and 5), ADR-0006 (Vite 8.4, React 19.3, React Router 8.5 in data mode, Dexie 4.4,
  Playwright 1.65; a dependency outside the table is T3).
- ADR-0008 (one origin per game; its games host shape supersedes ADR-0002's) and ADR-0009 (decisions 3 and 7: a device
  holds one profile, and switching profile sets the old one's unpushed saves aside).
- `docs/architecture/overview.md`.
- `docs/architecture/contracts/game-contract.md`, all of it, especially:
  - §2 (where a game is served);
  - §4.1 (tolerant readers, exact senders), §4.4 (refused saves are answered);
  - §5 (sequence, 10-second limit, `pause` right after `ready`);
  - §6 (sandbox, origins, CORS, the `MessagePort` of §6.2, and each **Re-proof (K5a)**), §7 (error codes), §8
    (budgets);
  - §10 (what keeps the protocol number), §11 (what the kit now checks).
- `docs/architecture/contracts/save-sync.md` §7:
  - the record (`data`, `base`, `unpushed`, `version`, where no record counts as `version` 0; at most 3 set-aside
    saves);
  - the game session, and "One session per profile and game on the device";
  - rules 1, 2, 6 and 10.
  K5a builds the hub's side of these and never a push or a pull.
- `docs/questions.md`: Q-023 (resolved: option 1, a `MessagePort` in `init`) and Q-024 (resolved by ADR-0008). The
  research note behind Q-024 is `docs/research/2026-12-07-offline-game-files.md` (§4: what a per-game origin opens up).
- The M0 log, K4 entry: what K4 left for K5 (M6, a shared helper that classifies a refused save; L7, save flood
  control; the Q-023 binding).
- `docs/architecture/identity.md` (the model of ADR-0009): a device holds one profile, whose id is a UUID. K5a only
  creates a local one (H10), which stays `local` until K5b's entry flow succeeds.
- `packages/contract`, `packages/game-sdk` (`src/connect.ts`, `src/port.ts`), `packages/game-kit`, `games/hello`.
- `archive/v1/tohe-PRD.md` §5.5 and §5.6 (L242–285): offline, cold start, saves. An input, not the spec.

## Decisions

Proposed by the master (2026-12-13) under the owner's standing rule: "cứ tự quyết định các giả định tốt sạch rẻ ổn
định và tự làm đi". H1 (two dependencies), H5, H9 and H10 are T3. "Rule N" means save-sync §7 rule N.

| # | Point | Proposal | Why |
| --- | --- | --- | --- |
| H1 | Stack | Vite 8.4.1, React 19.3.1 with `react-dom` 19.3.1, React Router 8.5.4 in data mode (`createBrowserRouter`, basename `/play`), Dexie 4.4.7 (all ADR-0006; checked on npm 2026-12-13). JSX is compiled by Vite's own Oxc transform from `"jsx": "react-jsx"` in the app's `tsconfig.json`, so no `@vitejs/plugin-react` (no Fast Refresh; a reload is enough). **T3:** `@types/react` 19.3.3 and `@types/react-dom` 19.3.0, type-only, dev dependencies, because React ships no types of its own | The accepted stack, with nothing added at run time. Vite 8.4.1 maps `jsx: react-jsx` to the automatic runtime itself (`dist/node/chunks/node.js`, `getRollupJsxPresets`, read from the npm tarball 2026-12-13) `[V]`; the builder confirms with a build. `@vitejs/plugin-react` would be a third new dependency for a dev convenience. React Router 8.5.4 lists both `@types` packages as optional peers |
| H2 | Routes | `/play/` lists the games of H3, one link each; `/play/:gameId` plays one. An unknown id shows a short not-found view with a link to `/`. Vietnamese only, `lang="vi"`; copy is placeholder `[A]`. A slim top bar with a link back to `/` and the game's title; the frame fills the rest | K6 links to `/play/hello` (PR #15). P1 decides the shelf and the languages; M0 needs one path that plays |
| H3 | Which games the hub knows | At build, a Vite plugin reads `games/*/game.json` and validates each with `manifestSchema` from `@toheplay/contract`. A bad manifest fails the build. The app imports the list (id, version, entry, title, capabilities, `saveBytes`) from a virtual module. **Each game has its own origin** (ADR-0008, decision 1), given by one function, `gameOrigin(id)` in `src/config.ts`: `https://<id>.games.<location.host>` at run time `[A]`, so `https://<id>.games.<players' host>` in prod and `https://<id>.games.toheplay.localhost:8443` in dev. When `VITE_TOHE_GAME_ORIGINS` is set at build, a JSON object from game id to origin, it wins `[A]`; only the E2E build sets it, since the harness has a port per game (H16). An id missing from a set map is a build error | No `catalog` module yet. It uses the same source and check as K6 (S3), so the site and the hub agree. The default follows ADR-0008's shape, so dev (Caddy) and prod need no setting. One function keeps every caller, the frame seam (H4) included, on the same origin |
| H4 | How a game document is loaded (ADR-0008) | One module, `apps/play/src/host/game-frame.ts`, owns the iframe's attributes, its `src` and how `#hub=` reaches the game, the check on a message from the frame, the target origin of `init`, and counting the frame's `load` events. Nothing else in the app touches the iframe. It builds Q-024's option 3 under the players' domain, as the table below says. K5a builds the **online path**; the game's service worker for offline files is K5c | ADR-0008, accepted 2026-12-13. One seam keeps the origin rules in one place, and the session, the store, pause and the SDK apart from them |
| H5 | Session over a `MessagePort` (**T3**, contract; Q-023 option 1, accepted 2026-12-07) | The game posts `hello` to `window.parent` as today. The hub takes the first `hello` that passes H4's check and names the id and version it loaded. It creates a `MessageChannel` and posts `init` to the frame with `port2` transferred. From then on every message in both directions (`ready`, `save`, `saved`, `pause`, `resume`) goes over the port, and the hub ignores every later window message from the frame. The SDK takes the port from the `init` event and stops listening on `window`. An `init` that carries no port is ignored: the SDK keeps sending `hello` and times out as today. The message schemas do not change: the port travels in `event.ports`, not in the data. The contract's §4.1, §4.3, §5 and §6.2 say so. K10's fake hub (`packages/game-kit`) transfers the port the same way, so conformance keeps passing | Q-023 binds a session to the document that received `init`; a page the game navigates to never holds the port. No game build has shipped, so the protocol stays 1 (§10, Q-023 resolution) |
| H6 | End and restart of a session | A session runs from `init` until its frame is removed (save-sync §7). The hub closes its port and removes the frame when the player leaves the route. A second `load` event from the frame means the game navigated itself (§6.1, §11). The hub then closes the port too and shows "Trò chơi đã dừng." with a retry button `[A]`. **Restart** (rule 10) is one function. It ends the session and starts the game again in a new frame, with a new `init` that carries the record's current save, and shows one quiet line, "Đã cập nhật bản lưu." `[A]`. It is idempotent per session: H11 and H12 may both ask for it, and the session ends once. A hidden page never restarts; it restarts when it becomes visible again. The cap counts one restart per session ended this way: a fourth within a minute shows the error view `[A]` | Defence in depth next to H5: the session ends at once instead of waiting for a stuck game. Rule 10 needs a restart, since a game gets its save only in `init` (contract §4.3). One function and one count keep the cap honest. A hidden game is paused (H12), so the restart can wait for the player |
| H7 | One session per game across tabs (save-sync §7, "One session per profile and game on the device") | Before it creates the frame, the hub asks for the Web Lock `tohe-session:<profileId>:<gameId>`. It holds the lock until the player leaves the route, across restarts. While another tab holds it, this tab shows "Trò này đang mở ở một thẻ khác." `[A]` and waits in the lock's queue. The game starts by itself when the lock is granted. Leaving the route drops the request. Without `navigator.locks` the hub runs unlocked, and rule 2 still guards the record | The spec asks K5a for it, with its wording. Waiting in the queue needs no retry button, and no restart loop starts between two tabs |
| H8 | Handshake | The hub starts the 10-second clock (`HANDSHAKE_TIMEOUT_MS`) when it creates the frame and stops it on `ready`. On timeout it closes the port and shows an error with "Thử lại" (reload the frame). When `navigator.onLine` is `false`, the error says the game needs the network to open the first time ("Trò này cần mạng để mở lần đầu.", v1 PRD §5.5) `[A]` | Contract §5. Until K5c, a game not in the HTTP cache cannot open offline, and the player should hear why |
| H9 | SDK `save()` that never settles (**T3**, contract, additive) | The SDK rejects a pending `save()` with a new code, `save-timeout`, when no `saved` arrives within `SAVE_TIMEOUT_MS` = 10 000 ms `[A]` (a constant in `packages/contract`). It ignores a late `saved` for that save. It is an **SDK-only** code, like `handshake-timeout`. `GameSdkErrorCode` gains it, `SAVE_ERROR_CODES` does not, and the hub never sends it. §7 gains the row, marked SDK, and §5 gains the sentence. The fix is in `packages/game-sdk/src/connect.ts` (the `pending` map, L88–96 today) | §4.1 promises "`save()` always settles", and today it hangs if the hub dies. §10 lets a new error code keep the protocol number. Reusing `save-failed` or `storage-failed` would change their meaning, which §10 calls breaking. 10 s matches the handshake limit and is far above a Dexie write; it is chosen, not measured |
| H10 | Data on the device (**T3**, data schema; changed by ADR-0009) | One Dexie database, `tohe-play`, version 1, with the field names of save-sync §7. Stores, with keys and indexes: (1) `records`, one per profile and game: key `[profileId+gameId]`, index `unpushed`; fields `data`, `base` (a server revision or `null`), `unpushed` (`1` or `0`), `version` (raised by every change of `data`; no record counts as 0), `bytes`, `updatedAt`. (2) `setAside`: key `++id`, index `[profileId+gameId]`; fields `data`, `keptAt` and `reason` (`stale-session` for rule 2, `conflict` for rule 8, `switched-profile` when the device takes another profile, ADR-0009 decision 7). It keeps the newest 3 per profile and game: setting a fourth aside drops the oldest in the same transaction. Nothing in it is ever pushed. (3) `meta`, key-value: `profile` = `{ id, username, server }`, where `id` is a UUIDv4, `username` is a string or `null`, and `server` is `'local'` or `'created'`. There is one profile or none: a device holds exactly one (ADR-0009, decision 3). `server` is `'local'` only until K5b's entry flow succeeds. There is no `profiles` store and no active-profile key. On the first visit, when `meta` has no `profile`, the hub creates one locally with `crypto.randomUUID()`, `username: null` and `server: 'local'`. The store module offers `setAside(...)`, so K5b's rule 8 and its profile switch use the same cap. K5a writes `data`, `version`, `unpushed: 1` and keeps `base` (`null` for a new record); it never pushes. K5b adds only fields that are not indexed, which IndexedDB stores need no version for. A new key or index is a new Dexie version with an upgrade function, never an edit of version 1. K5b's packet carries the same shape | Saves are keyed by profile from the start, so K5b only adds sync. One profile per device (ADR-0009) needs no store of its own, and a `meta` entry cannot hold two. The spec's names, so code and spec read alike. `unpushed` is a number because IndexedDB cannot index booleans. `version` is what rules 2, 7 and 9 compare. One schema written once avoids a migration on players' phones |
| H11 | Saves in the hub (rules 1 and 2) | Every game message is read by one helper in `packages/contract`, `readGameMessage(raw, saveBytes)`. It returns a message, a refused `save` with its `requestId` and §7 code, or "ignore" (contract §4.4; the M6 item of the K4 log). A `save` when the manifest does not declare `save` is refused with `not-declared`. Accepted saves are written one at a time per session. While one is being written, a newer one replaces any that waits, and each replaced save is answered `ok` once the newer one is stored (L7, flood control). **Each write is one Dexie transaction (rule 2)**, with two outcomes. If the record's `version` (0 when there is none) is still the one the session saw, the write replaces `data`, raises `version`, keeps `base` and sets `unpushed`. The session sets the version it expects to that new value **before** the transaction commits, and rolls it back if the transaction aborts. Otherwise the save goes to `setAside` (reason `stale-session`) and the hub asks for a restart (H6). Either way the save is stored and answered `saved ok`. A failed write answers `storage-failed`. There is no network call anywhere on this path | ADR-0002 rule 5 and rules 1 and 2. One shared reader keeps the hub and the kit on the same rules. Coalescing bounds the writes a game in a tight loop can cause. A replaced save is older than the one stored, so `ok` tells the game the truth about its state. Setting the expected version before the commit means H12 never sees the session's own write as a change |
| H12 | Watching the record (rule 10) | While a session runs, the hub watches, with Dexie's `liveQuery` (which also sees other tabs' Dexie writes): its record and `meta.profile` (H10). It asks for a restart (H6) when the record's `version` is **above** the version the session expects, when the record disappears, or when the device's profile changes its `id` or is removed. The last two happen when K5b puts another profile on the device (its entry flow, or a switch: ADR-0009, decision 7). K5b only writes records (rules 8 and 9), set-aside saves and `meta.profile`; the restart is the hub's | One mechanism for every cause: a pull, a take after a `409`, a profile change, another tab. K5b needs no hook into the session |
| H13 | Pause and resume | The hub sends `pause` when the page becomes hidden (`visibilitychange`) and `resume` when it is visible again. It never sends them before `ready` and never sends two `pause`s in a row. A page hidden at `ready` gets `pause` right after it (§5) | Contract §5 and §11; a phone switches apps often. The page's own overlays come later |
| H14 | `init` values, and the time before `init` | `seed` comes from `crypto.getRandomValues`: a 32-bit unsigned integer per session. `save` is the record of the device's profile (H10) for this game, or `null`, and the session expects that record's `version`. `locale: "vi"` and `muted: false` until settings exist `[A]`. One hook, `beforeInit(gameId)`, runs **in parallel** with loading the frame; it resolves at once in K5a, and K5b fills it with the pull before play (rule 6). The hub sends `init` once the first valid `hello` has arrived and the hook has settled or `PULL_BEFORE_INIT_MS` (2500) has passed, whichever is first. Then it reads the record. The hub caps the wait itself, so a slow hook never eats the 10-second handshake | Contract §4.3 and §9. Running the hook while the game loads hides most of the 2.5 s. Reading the record after the hook gives the game the pulled save, so a restart (rule 10) is rare |
| H15 | Games in dev and tests | The games are served by K10's server and headers from `@toheplay/game-kit`, in dev on `127.0.0.1:${TOHE_GAMES_PORT:-7400}` and in the E2E harness, **one origin per game** as "Games origins in dev and tests" says: a game at `/<version>/` on its own origin, picked from `Host` in dev and by a listener per game in tests. In dev it serves every `games/*/dist`. The dev stack moves with it: `*.games.toheplay.localhost` in `deploy/compose/Caddyfile`, and `docs/guides/development.md` (a K2 change, inside K5a). `apps/play`'s `dev` runs Vite on `127.0.0.1:${TOHE_PLAY_PORT:-7300}` with base `/play/` and polling, and the games server | One games server and one source of headers, the reference for K9's `games` service, which routes by host (ADR-0008, decision 8). Caddy already proxies the players' host to these ports (K2); only the games site changes |
| H16 | Tests | Logic runs in Vitest on Node, with the store behind a small interface and an in-memory version. It covers the session (a fake frame window with Node's real `MessageChannel`), the save queue, H11's reader and version check, H12's watcher and H6's restart, including one count per session end and no restart while hidden. The Dexie store and the whole hub with `games/hello` run under Playwright 1.65.2 (ADR-0006; the catalog entry K10 added) in Chromium and WebKit. The harness serves the Play build and the games over HTTPS on `127.0.0.1` ports, **a port per game**, so each game has its own origin (ADR-0008), with a self-signed certificate made by `openssl` at start `[A]`, and Playwright ignores the certificate. At least two fixture games run at once, so a test can show that one game's origin serves none of the other's files. The E2E build alone exposes a test hook, `window.__toheTest` `[A]`, that writes through the app's own Dexie: `liveQuery` sees only Dexie writes, not raw IndexedDB ones. No `fake-indexeddb` | Real browsers test the real IndexedDB; a Node fake would be a T3 dependency (`fake-indexeddb` 6.2.9) and tests a copy. HTTPS now matches dev and prod, and K5b needs it for the `__Host-` cookie and the API's `https://` origin (K8's config refuses `http:`) |
| H17 | JS budget | Measure only, as K6 S4: the build writes the JS bytes (raw and gzip) of `/play/hello` to `apps/play/dist/budget.json` and prints them. No limit until P1/P3 sets one | M0 done-when: "the JS budget for `/play` is measured and logged" |
| H18 | Decision record | As with K4, K8 and K11, the accepted packet is the record. A new living doc, `docs/architecture/play.md`, says what is: the routes, the frame seam and the session with its port, lock and restart. It also covers the store schema (H10), pause, errors, and what a game can reach. **A game reaches only its own save**, and its own storage on its own origin (contract §6.1). Messages carry no game id. The hub binds the session to the game id it loaded and answers only the first `hello`. So whichever document holds the port reaches only that game's save, including a game that navigates before its first `load`. If the owner prefers an ADR for H10, the master writes it before the build | One home per fact; the contract carries H5 and H9 |
| H19 | Conformance under one origin per game (ADR-0008) | K5a moves `packages/game-kit` to the contract's §6 and §11. (1) **Origins:** the kit serves each game on its own origin (a listener per game) at `/<version>/`, and its fake hub frames it with `sandbox="allow-scripts allow-same-origin"`, checks `event.source` and `event.origin`, and posts `init` to the game's origin, with the port of H5. The check "no request leaves the folder" becomes "no request leaves `/<version>/` on the game's origin". (2) **Headers** (`src/headers.ts`): `sandbox allow-scripts allow-same-origin` in the CSP, `frame-ancestors <players' origin>` as today, and `X-Robots-Tag: noindex` (ADR-0009, decision 1: every response). The other headers stay (contract §6.3). (3) **New checks**, each a separate test that fails the game: **no cookie**, and **no storage outside `save()`** (contract §11). How they detect it `[A]`: an init script, in every frame before the game's scripts, records each call to the setter of `document.cookie`, `cookieStore.set` (where it exists), `Storage.prototype.setItem`, `indexedDB.open`, and `Cache.prototype.put`, `add` and `addAll`; init scripts do not run in a service worker, so the list below covers the game's worker. After the run (handshake, a save, pause and resume) the kit lists, in the game's frame, `document.cookie`, `localStorage`, `sessionStorage`, `indexedDB.databases()` and every Cache Storage entry, and reads the browser context's cookies (`context.cookies()`). A cookie anywhere, any write to Web Storage or IndexedDB, or a cached URL outside `/<version>/` or whose body differs from the built file fails. The kit sees only what a game does during its run: a game that writes later, or on a condition the run never meets, passes. So the rule also rests on review (Q-010). A broken fixture for each (a cookie, `localStorage`, IndexedDB, a cache entry that is not a built file) fails its test. (4) **Re-proof:** every statement the contract marks **Re-proof (K5a)** runs again as a probe under the game's own origin, in Chromium and WebKit (CORS, `#hub=`, self-navigation and the port, the hub's document out of reach, a same-origin `fetch` under `connect-src 'self'`, a `new Worker('./x.js')`), and K5a writes the results, with the CI run, into those places of the contract. A result that contradicts the contract is a stop: report it | ADR-0008 decisions 2, 5, 6.4 and 7 make these the kit's job, now that the browser no longer enforces them. One harness for the kit and the hub keeps them on one model. Recording calls catches a write that is cleaned up later; the list after the run catches writes the recorder missed. The evidence under the opaque origin stays in the contract as the record |

### The game-frame seam (H4)

Q-024 option 3, under the players' domain ([ADR-0008](../../../decisions/0008-one-origin-per-game.md)). Options 1, 2
and 4 were not chosen ([Q-024](../../../questions.md#q-024-how-does-a-game-opened-once-play-offline)).

| What the seam decides | Behaviour |
| --- | --- |
| Iframe `sandbox` | `allow-scripts allow-same-origin` (contract §6.1) |
| Document | `src` = `<game origin>/<version>/<entry>#hub=<hub origin>`, the game origin from H3's `gameOrigin(id)` |
| Check on a window message from the frame | `event.source` is the frame **and** `event.origin` is the game's origin (contract §6.2) |
| Target origin of `init` | The game's origin (contract §6.2) |
| CSP of the game | Header from the games server, `packages/game-kit/src/headers.ts`: `sandbox allow-scripts allow-same-origin`, `frame-ancestors <players' origin>` (H19) |
| Dev and E2E harness | One origin per game: a host per game in Caddy, a port per game in the harness (see below) |
| Offline game files (K5c) | The game's own service worker on its origin, a default one from the SDK or the kit |

### Games origins in dev and tests (H3, H15, H16)

The mapping below is proposed in this packet `[A]`. In every setting, an origin serves exactly one game: a request on
one game's origin never reaches another game's files (ADR-0008, decision 2).

- **The games server** (K10's `node:http` server in `@toheplay/game-kit`) serves one game at `/<version>/` on that
  game's origin, where `<version>` is the one in the game's built `game.json`. Every other path answers `404`.
- **Dev.** `deploy/compose/Caddyfile` replaces the site `games.toheplay.localhost` with `*.games.toheplay.localhost`:
  `tls internal` (one wildcard certificate from Caddy's internal CA), `import stack_check`, and
  `reverse_proxy 127.0.0.1:{$TOHE_GAMES_PORT:7400}` with the `Host` header passed as it is (Caddy's default). The
  games server's dev entry picks the game from `Host`: `<id>.games.<rest>` serves `games/<id>/dist` when `<id>` is the
  `id` of a built game, and every other host answers `404`. So
  `https://hello.games.toheplay.localhost:8443/1.0.0/index.html` serves `games/hello/dist/index.html`. Picking the game
  from `Host` in the games server, not by a rewrite in Caddy, is the shape K9's `games` service needs behind an edge
  that routes by host (ADR-0008, decision 8).
- **E2E harness and the kit.** One listener per game on a free `127.0.0.1` port, bound to that game; no `Host`
  mapping, since tests have no DNS for per-game names. The harness takes its ports first, then makes the E2E build with
  `VITE_TOHE_GAME_ORIGINS` (H3). The E2E harness is HTTPS (H16); the kit stays on HTTP as today, a secure context on
  `127.0.0.1`.
- `docs/guides/development.md` ("Hosts and ports", "Play") says how to reach a game in dev, and `pnpm stack:ca` covers
  the wildcard certificate with the same root.

## Scope

**In:**

1. **`apps/play`** (`@toheplay/play`, private): H1–H18. Layout `[A]`:
   - `src/host/`: the frame seam, the session, the save queue, the lock, the restart;
   - `src/store/`: the store interface, with Dexie and in-memory versions;
   - `src/routes/`; `src/config.ts` (`gameOrigin(id)`, H3); `vite.config.ts` (H3's plugin);
   - `e2e/`: the harness, the Playwright config, the tests and the fixture games;
   - `scripts/`: H17's measurement.
   Scripts: `dev`, `build`, `typecheck`, `test` and `e2e`.
2. **`packages/contract`:** `SAVE_TIMEOUT_MS` (H9), `readGameMessage` (H11) and `MAX_ID_LENGTH` 63 (one DNS
   label, ADR-0008), with tests. No other schema change, and `SAVE_ERROR_CODES` stays as it is.
3. **`packages/game-sdk`:** the port flow (H5) and the save timeout (H9). Tests on Node with the real `MessageChannel`:
   - `init` with a port completes the handshake, and later traffic goes over it;
   - an `init` without a port is ignored;
   - window messages after `init` are ignored;
   - `save()` rejects with `save-timeout` after 10 s (fake timers) and ignores a late `saved`;
   - the existing tests still pass.
   Report the SDK's built size before and after.
4. **`packages/game-kit`:** its fake hub transfers the port (H5); its server serves one game per origin, and every
   game in dev (H15); one origin per game, the headers, the new checks and the re-run probes (H19). Nothing else
   there. `pnpm conformance` passes, with the new checks.
5. **Contract** `docs/architecture/contracts/game-contract.md`: §4.1, §4.3, §5, §6.2 for H5; §5 and §7 for H9; and the
   results at each place marked **Re-proof (K5a)** in §6 and §11 (H19). ADR-0008's normative text is already there;
   nothing else normative changes. If the build shows the contract is wrong, stop and report.
6. **Dev stack** (a K2 change, H15): `deploy/compose/Caddyfile` serves `*.games.toheplay.localhost` as "Games origins
   in dev and tests" says, in place of `games.toheplay.localhost`.
7. **Docs:**
   - `docs/architecture/play.md` (H18), linked from `docs/architecture/overview.md`;
   - `docs/guides/development.md`: "Hosts and ports" and the stack check with
     `https://<id>.games.toheplay.localhost:8443` in place of the `games.` host; a section "Play": dev, `pnpm build`
     first so `games/*/dist` exists, the E2E run and its prerequisites, and where `budget.json` is.
8. **Root and CI:** a root script `pnpm e2e`; a CI job `e2e` that builds, installs the Playwright browsers (cached by
   version, `--with-deps` on `ubuntu-latest` only) and runs it in Chromium and WebKit. `turbo.json` outputs only if
   needed.
9. **Catalog:** H1's packages, exact versions. Playwright is already there from K10.

**Out:**

- Sync, the entry flow, profiles on the server, the API client (K5b). No request to `/api` at all.
- Service worker, web manifest, install offer, offline game files, persistent storage (K5c; see "Later").
- Usernames and profile switching (K5b), settings (locale, mute), the shelf design, i18n, design tokens,
  `packages/ui`.
- The `games` service in prod, its image, routing by host and the wildcard certificate (K9).
- Any dependency other than H1's. A new one is a stop: report it.

## Paths you may change

`apps/play/**`, `packages/contract/**`, `packages/game-sdk/**`, `packages/game-kit/**` (H5, H15 and H19 only),
`docs/architecture/contracts/game-contract.md` (§4.1, §4.3, §5, §6.2, §7, and the **Re-proof (K5a)** places of §6 and
§11 only), `docs/architecture/play.md`, `docs/architecture/overview.md` (a link), `docs/guides/development.md`,
`deploy/compose/Caddyfile`, `.env.example`, `package.json` (scripts only), `pnpm-workspace.yaml`, `pnpm-lock.yaml`
(through pnpm only), `turbo.json`, `.github/workflows/ci.yml`.

## Done when

Run with Node 26 (`source ~/.nvm/nvm.sh && nvm use 26`):

- `pnpm install --frozen-lockfile` after the change, then `pnpm verify` and `pnpm conformance`, pass. Paste the tails.
  The kit's broken fixtures (a cookie, `localStorage`, IndexedDB, a cache entry that is not a built file) each fail
  their check (H19), and a test of the games server shows that one game's origin serves none of another game's files.
- `MAX_ID_LENGTH` in `packages/contract` is 63, one DNS label (contract §3, ADR-0008), and a test refuses an id of 64
  characters.
- Each **Re-proof (K5a)** probe has run in Chromium and WebKit, and its result is in the contract (CI's `conformance`
  job for WebKit, as below).
- `pnpm e2e` passes in **Chromium locally**. Paste the tail and the time it took. WebKit is proven by CI's `e2e` job,
  as in K10: the owner's machine lacks WebKit's system libraries, and `sudo` is forbidden there. The tests, each
  separate:
  - `/play/hello` completes the handshake, a tap saves, the save is in IndexedDB, and a reload restores the taps from
    `init.save`;
  - after the game has loaded, `context.setOffline(true)`; a tap still answers `saved ok` and is in IndexedDB;
  - a fixture game that navigates its own frame: the new document's `save` and `hello` change nothing, and the hub
    ends the session (H6);
  - a fixture whose `hello` names another version never gets `init`, and the hub shows the error after 10 s
    (Playwright's clock);
  - a hidden page gets `pause`, and `resume` when visible (H13);
  - **stale session (rules 2 and 10), step by step**, with a fixture game that saves on demand:
    1. the page is made hidden (H13), so the restart waits;
    2. the test hook raises the record's `version` through the app's Dexie, as a pull would;
    3. the test makes the old session save;
    4. that save is in `setAside`, answered `saved ok`, and the record is unchanged;
    5. the page is made visible: the game restarts once, and its new `init` carries the record's save;
  - **two tabs:** a second page on `/play/hello` in the same context shows the other-tab line and starts the game by
    itself when the first page closes (H7);
  - `/play/nope` shows the not-found view;
  - the game's frame has the game's own origin, and a message posted to the hub from another frame or origin is
    ignored (H4).
- `apps/play/dist/budget.json` exists. Paste it.
- With the stack up (`pnpm stack:up`, `pnpm stack:ca`), `pnpm build`, and `pnpm --filter @toheplay/play dev`
  running, and **no API running**:
  `curl --cacert .dev/caddy-root.crt https://hello.games.toheplay.localhost:8443/__stack` answers `ok`;
  `https://toheplay.localhost:8443/play/hello` plays `games/hello` from
  `https://hello.games.toheplay.localhost:8443` in Chromium (Playwright against the dev URL is fine), and a reload
  keeps the taps. Stop the dev server and run
  `pnpm stack:reset`.
- `node scripts/check-docs.ts` passes.
- The master, not the builder: CI runs the `e2e` job green, Chromium and WebKit, on the pull request.

## Constraints

- Servers bind to `127.0.0.1` on free ports in tests; never 80, 443 or 5432. No Docker in K5a.
- Install browsers with `pnpm exec playwright install chromium`, and WebKit only if it runs without system changes.
  Never `sudo` or `--with-deps` on the owner's host. CI installs both on `ubuntu-latest`.
- Only the `toheplay` Compose project. Watchers poll; never start an inotify watcher.
- Never weaken a check. Do not commit, push or open a PR.

## Later: what K5c will need

K5c is not a packet yet. Q-024 is answered (ADR-0008). From the sources, it will need:

- **The default service worker for a game's offline files** (ADR-0008, decision 3), provided by the SDK or the kit,
  registered on the game's own origin; and a measurement of the cross-origin frame's storage quota on a real iPhone
  (ADR-0008, consequences).
- **`vite-plugin-pwa` 2.0.0** (ADR-0006, already accepted) for the hub's own service worker, so `/play` itself opens
  offline, and the web manifest (start URL `/play`, icons, v1 PRD §5.5).
- `navigator.storage.persist()` and how to ask for it (v1 asks in the installed app).
- The offline strip ("Đang mất mạng. Trò đã mở trước đó vẫn chơi được.") and the 3-second grace before "Trò này cần
  mạng để mở lần đầu." (v1 PRD §5.5).
- The install offer and the update rule: never apply a new version during a game (v1 PRD §5.5).
- A measured first paint of `/play` on the reference phone (vision: Galaxy A55, Samsung Internet).

## Report

Return:

- the files changed;
- the commands run, with the tails of their output, and the versions resolved;
- how JSX builds without `@vitejs/plugin-react` (H1);
- the SDK's built size before and after;
- `budget.json`;
- each **Re-proof (K5a)** probe's result per browser, and the CI run;
- each deviation from this packet or the contract, and why;
- open questions.

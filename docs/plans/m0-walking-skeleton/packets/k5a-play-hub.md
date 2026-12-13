# Packet K5a: Play hub

- **Milestone:** M0, the walking skeleton.
- **Tier:** T2 (rule of 2026-12-13): a `reviewer` at effort high read this packet and the master took every finding;
  the owner sees it in the pull request. The owner accepted the T3 points below on 2026-12-13 ("D5 yes"); the
  Decisions table is their record:
  - **H5**: the session moves to a `MessagePort` (a contract change; the choice itself is Q-023, already accepted);
  - **H9**: a new SDK error code, `save-timeout` (a contract change, additive);
  - **H10**: the data schema the Play app keeps on the device;
  - **H1**: two type-only dependencies outside ADR-0006 (`@types/react`, `@types/react-dom`).
- **Worker:** `builder`, effort high (a contract change that the hub, the SDK and the kit must fit, and the device's
  first database).
- **Depends on:**
  - K4 merged (it is);
  - K10 merged first: K5a uses its games server and headers, and updates its fake hub (H5, H15);
  - K11 merged, with `save-sync.md` accepted by the owner: K5a builds the hub's side of its §7;
  - **Q-024 answered by the owner before the build starts** (owner, 2026-12-07, the §5.5 verdict in
    `docs/plans/p1-product-reframe/log.md`: how offline game files are built is decided before K5 starts).
  - Not on K8. It adds dependencies, so it takes a turn in the lockfile queue.

## Goal

`apps/play`, the Play zone: a React SPA at `/play/<gameId>` that loads a game from the games host in a sandboxed
iframe, runs the protocol 1 session over a `MessagePort`, and keeps saves on the device. It uses Dexie, offline first:
a save is written on the device and answered, and nothing waits for the network. It runs one session per game across
tabs, pauses and resumes the game, and restarts it when its save changes underneath. With it, the SDK moves to the
port and its `save()` always settles. Done, `games/hello` plays from `/play/hello`, loaded online, and its saves
survive a reload with the API off. Sync with the server is K5b; offline game files and install are K5c.

## Read first

- `AGENTS.md`, `docs/guides/development.md` (sections "Local stack", "Hosts and ports", "Watchers", "Conformance").
- ADR-0002 (the shape; rules 2, 3 and 5), ADR-0006 (Vite 8.4, React 19.3, React Router 8.5 in data mode, Dexie 4.4,
  Playwright 1.65; a dependency outside the table is T3).
- `docs/architecture/overview.md`.
- `docs/architecture/contracts/game-contract.md`, all of it, especially:
  - §4.1 (tolerant readers, exact senders), §4.4 (refused saves are answered);
  - §5 (sequence, 10-second limit, `pause` right after `ready`);
  - §6 (sandbox, origins, CORS, the `MessagePort` of §6.2), §7 (error codes), §8 (budgets);
  - §10 (what keeps the protocol number), §11.
- `docs/architecture/contracts/save-sync.md` §7:
  - the record (`data`, `base`, `unpushed`, `version`, where no record counts as `version` 0; at most 3 set-aside
    saves);
  - the game session, and "One session per profile and game on the device";
  - rules 1, 2, 6 and 10.
  K5a builds the hub's side of these and never a push or a pull. Until K11 merges, read it from commit `b6c66f3` on
  `origin/worktree-m0-k11-save-sync`.
- `docs/questions.md`: Q-023 (resolved: option 1, a `MessagePort` in `init`) and Q-024 (offline game files; its answer
  picks the column of the H4 table this build follows). The research note behind Q-024 is
  `docs/research/2026-12-07-offline-game-files.md`.
- The M0 log, K4 entry: what K4 left for K5 (M6, a shared helper that classifies a refused save; L7, save flood
  control; the Q-023 binding).
- `docs/architecture/identity.md` §4.1 step 1 (a profile is created on the device, offline, with
  `crypto.randomUUID()`).
- `packages/contract`, `packages/game-sdk` (`src/connect.ts`, `src/port.ts`), `packages/game-kit`, `games/hello`.
- `archive/v1/tohe-PRD.md` §5.5 and §5.6 (L242–285): offline, cold start, saves. An input, not the spec.

## Decisions

Proposed by the master (2026-12-13) under the owner's standing rule: "cứ tự quyết định các giả định tốt sạch rẻ ổn
định và tự làm đi". H1 (two dependencies), H5, H9 and H10 are T3. "Rule N" means save-sync §7 rule N.

| # | Point | Proposal | Why |
| --- | --- | --- | --- |
| H1 | Stack | Vite 8.4.1, React 19.3.1 with `react-dom` 19.3.1, React Router 8.5.4 in data mode (`createBrowserRouter`, basename `/play`), Dexie 4.4.7 (all ADR-0006; checked on npm 2026-12-13). JSX is compiled by Vite's own Oxc transform from `"jsx": "react-jsx"` in the app's `tsconfig.json`, so no `@vitejs/plugin-react` (no Fast Refresh; a reload is enough). **T3:** `@types/react` 19.3.3 and `@types/react-dom` 19.3.0, type-only, dev dependencies, because React ships no types of its own | The accepted stack, with nothing added at run time. Vite 8.4.1 maps `jsx: react-jsx` to the automatic runtime itself (`dist/node/chunks/node.js`, `getRollupJsxPresets`, read from the npm tarball 2026-12-13) `[V]`; the builder confirms with a build. `@vitejs/plugin-react` would be a third new dependency for a dev convenience. React Router 8.5.4 lists both `@types` packages as optional peers |
| H2 | Routes | `/play/` lists the games of H3, one link each; `/play/:gameId` plays one. An unknown id shows a short not-found view with a link to `/`. Vietnamese only, `lang="vi"`; copy is placeholder `[A]`. A slim top bar with a link back to `/` and the game's title; the frame fills the rest | K6 links to `/play/hello` (PR #15). P1 decides the shelf and the languages; M0 needs one path that plays |
| H3 | Which games the hub knows | At build, a Vite plugin reads `games/*/game.json` and validates each with `manifestSchema` from `@toheplay/contract`. A bad manifest fails the build. The app imports the list (id, version, entry, title, capabilities, `saveBytes`) from a virtual module. The games origin is `VITE_TOHE_GAMES_ORIGIN` when set at build, else `https://games.<location.host>` at run time `[A]`, in one function | No `catalog` module yet. It uses the same source and check as K6 (S3), so the site and the hub agree. The default follows the ADR-0002 shape, so dev (Caddy) and prod need no setting; tests set the variable. Q-024 option 3 changes this function only (H4) |
| H4 | How a game document is loaded (Q-024) | One module, `apps/play/src/host/game-frame.ts`, owns everything that depends on Q-024: the iframe's attributes, `src` or `srcdoc`, how `#hub=` reaches the game, the check on a message from the frame, the target origin of `init`, and counting the frame's `load` events. Nothing else in the app touches the iframe. K5a builds the **online path** of the option the owner picks, as the table below says; storing game files for offline play is K5c | The owner decides Q-024 before K5 builds (§5.5 verdict). Keeping it behind one seam keeps the session, the store, pause and the SDK the same under every option |
| H5 | Session over a `MessagePort` (**T3**, contract; Q-023 option 1, accepted 2026-12-07) | The game posts `hello` to `window.parent` as today. The hub takes the first `hello` that passes H4's check and names the id and version it loaded. It creates a `MessageChannel` and posts `init` to the frame with `port2` transferred. From then on every message in both directions (`ready`, `save`, `saved`, `pause`, `resume`) goes over the port, and the hub ignores every later window message from the frame. The SDK takes the port from the `init` event and stops listening on `window`. An `init` that carries no port is ignored: the SDK keeps sending `hello` and times out as today. The message schemas do not change: the port travels in `event.ports`, not in the data. The contract's §4.1, §4.3, §5 and §6.2 say so. K10's fake hub (`packages/game-kit`) transfers the port the same way, so conformance keeps passing | Q-023 binds a session to the document that received `init`; a page the game navigates to never holds the port. No game build has shipped, so the protocol stays 1 (§10, Q-023 resolution) |
| H6 | End and restart of a session | A session runs from `init` until its frame is removed (save-sync §7). The hub closes its port and removes the frame when the player leaves the route. A second `load` event from the frame means the game navigated itself (§6.1, §11). The hub then closes the port too and shows "Trò chơi đã dừng." with a retry button `[A]`. **Restart** (rule 10) is one function. It ends the session and starts the game again in a new frame, with a new `init` that carries the record's current save, and shows one quiet line, "Đã cập nhật bản lưu." `[A]`. It is idempotent per session: H11 and H12 may both ask for it, and the session ends once. A hidden page never restarts; it restarts when it becomes visible again. The cap counts one restart per session ended this way: a fourth within a minute shows the error view `[A]` | Defence in depth next to H5: the session ends at once instead of waiting for a stuck game. Rule 10 needs a restart, since a game gets its save only in `init` (contract §4.3). One function and one count keep the cap honest. A hidden game is paused (H12), so the restart can wait for the player |
| H7 | One session per game across tabs (save-sync §7, "One session per profile and game on the device") | Before it creates the frame, the hub asks for the Web Lock `tohe-session:<profileId>:<gameId>`. It holds the lock until the player leaves the route, across restarts. While another tab holds it, this tab shows "Trò này đang mở ở một thẻ khác." `[A]` and waits in the lock's queue. The game starts by itself when the lock is granted. Leaving the route drops the request. Without `navigator.locks` the hub runs unlocked, and rule 2 still guards the record | The spec asks K5a for it, with its wording. Waiting in the queue needs no retry button, and no restart loop starts between two tabs |
| H8 | Handshake | The hub starts the 10-second clock (`HANDSHAKE_TIMEOUT_MS`) when it creates the frame and stops it on `ready`. On timeout it closes the port and shows an error with "Thử lại" (reload the frame). When `navigator.onLine` is `false`, the error says the game needs the network to open the first time ("Trò này cần mạng để mở lần đầu.", v1 PRD §5.5) `[A]` | Contract §5. Until K5c, a game not in the HTTP cache cannot open offline, and the player should hear why |
| H9 | SDK `save()` that never settles (**T3**, contract, additive) | The SDK rejects a pending `save()` with a new code, `save-timeout`, when no `saved` arrives within `SAVE_TIMEOUT_MS` = 10 000 ms `[A]` (a constant in `packages/contract`). It ignores a late `saved` for that save. It is an **SDK-only** code, like `handshake-timeout`. `GameSdkErrorCode` gains it, `SAVE_ERROR_CODES` does not, and the hub never sends it. §7 gains the row, marked SDK, and §5 gains the sentence. The fix is in `packages/game-sdk/src/connect.ts` (the `pending` map, L88–96 today) | §4.1 promises "`save()` always settles", and today it hangs if the hub dies. §10 lets a new error code keep the protocol number. Reusing `save-failed` or `storage-failed` would change their meaning, which §10 calls breaking. 10 s matches the handshake limit and is far above a Dexie write; it is chosen, not measured |
| H10 | Data on the device (**T3**, data schema) | One Dexie database, `tohe-play`, version 1, with the field names of save-sync §7. Stores, with keys and indexes: (1) `profiles`: key `id`, a UUIDv4; fields `name` and `avatar`, `null` until the server names them; `createdAt`; `server`, one of `local`, `created` or `full`. (2) `records`, one per profile and game: key `[profileId+gameId]`, index `unpushed`; fields `data`, `base` (a server revision or `null`), `unpushed` (`1` or `0`), `version` (raised by every change of `data`; no record counts as 0), `bytes`, `updatedAt`. (3) `setAside`: key `++id`, index `[profileId+gameId]`; fields `data`, `keptAt` and `reason` (`stale-session` for rule 2, `conflict` for rule 8). It keeps the newest 3 per profile and game: setting a fourth aside drops the oldest in the same transaction. Nothing in it is ever pushed. (4) `meta`, key-value: `activeProfileId`. On the first visit the hub creates one profile locally with `crypto.randomUUID()` (identity §4.1 step 1) and makes it active. The store module offers `setAside(...)`, so K5b's rule 8 uses the same cap. K5a writes `data`, `version`, `unpushed: 1` and keeps `base` (`null` for a new record); it never pushes. K5b adds only fields that are not indexed, which IndexedDB stores need no version for. A new key or index is a new Dexie version with an upgrade function, never an edit of version 1 | Saves are keyed by profile from the start, so K5b only adds sync. The spec's names, so code and spec read alike. `unpushed` is a number because IndexedDB cannot index booleans. `version` is what rules 2, 7 and 9 compare. One schema written once avoids a migration on players' phones |
| H11 | Saves in the hub (rules 1 and 2) | Every game message is read by one helper in `packages/contract`, `readGameMessage(raw, saveBytes)`. It returns a message, a refused `save` with its `requestId` and §7 code, or "ignore" (contract §4.4; the M6 item of the K4 log). A `save` when the manifest does not declare `save` is refused with `not-declared`. Accepted saves are written one at a time per session. While one is being written, a newer one replaces any that waits, and each replaced save is answered `ok` once the newer one is stored (L7, flood control). **Each write is one Dexie transaction (rule 2)**, with two outcomes. If the record's `version` (0 when there is none) is still the one the session saw, the write replaces `data`, raises `version`, keeps `base` and sets `unpushed`. The session sets the version it expects to that new value **before** the transaction commits, and rolls it back if the transaction aborts. Otherwise the save goes to `setAside` (reason `stale-session`) and the hub asks for a restart (H6). Either way the save is stored and answered `saved ok`. A failed write answers `storage-failed`. There is no network call anywhere on this path | ADR-0002 rule 5 and rules 1 and 2. One shared reader keeps the hub and the kit on the same rules. Coalescing bounds the writes a game in a tight loop can cause. A replaced save is older than the one stored, so `ok` tells the game the truth about its state. Setting the expected version before the commit means H12 never sees the session's own write as a change |
| H12 | Watching the record (rule 10) | While a session runs, the hub watches, with Dexie's `liveQuery` (which also sees other tabs' Dexie writes): its record and `meta.activeProfileId`. It asks for a restart (H6) when the record's `version` is **above** the version the session expects, when the record disappears, or when the active profile changes. The last two happen when K5b re-keys a profile after `profile_id_taken`. K5b only writes records (rules 8 and 9) and profiles; the restart is the hub's | One mechanism for every cause: a pull, a take after a `409`, a re-key, another tab. K5b needs no hook into the session |
| H13 | Pause and resume | The hub sends `pause` when the page becomes hidden (`visibilitychange`) and `resume` when it is visible again. It never sends them before `ready` and never sends two `pause`s in a row. A page hidden at `ready` gets `pause` right after it (§5) | Contract §5 and §11; a phone switches apps often. The page's own overlays come later |
| H14 | `init` values, and the time before `init` | `seed` comes from `crypto.getRandomValues`: a 32-bit unsigned integer per session. `save` is the active profile's record of this game, or `null`, and the session expects that record's `version`. `locale: "vi"` and `muted: false` until settings exist `[A]`. One hook, `beforeInit(gameId)`, runs **in parallel** with loading the frame; it resolves at once in K5a, and K5b fills it with the pull before play (rule 6). The hub sends `init` once the first valid `hello` has arrived and the hook has settled or `PULL_BEFORE_INIT_MS` (2500) has passed, whichever is first. Then it reads the record. The hub caps the wait itself, so a slow hook never eats the 10-second handshake | Contract §4.3 and §9. Running the hook while the game loads hides most of the 2.5 s. Reading the record after the hook gives the game the pulled save, so a restart (rule 10) is rare |
| H15 | Games in dev and tests | The games are served by K10's server and headers from `@toheplay/game-kit`, in dev on `127.0.0.1:${TOHE_GAMES_PORT:-7400}` and in the E2E harness. If that server serves one game folder only, K5a extends it to serve every `games/*/dist` at `/<id>/<version>/`, and changes nothing else. `apps/play`'s `dev` runs Vite on `127.0.0.1:${TOHE_PLAY_PORT:-7300}` with base `/play/` and polling, and the games server | One games server and one source of headers, the reference for K9. Caddy already routes both hosts to these ports (K2) |
| H16 | Tests | Logic runs in Vitest on Node, with the store behind a small interface and an in-memory version. It covers the session (a fake frame window with Node's real `MessageChannel`), the save queue, H11's reader and version check, H12's watcher and H6's restart, including one count per session end and no restart while hidden. The Dexie store and the whole hub with `games/hello` run under Playwright 1.65.2 (ADR-0006; the catalog entry K10 added) in Chromium and WebKit. The harness serves the Play build and the games over HTTPS on `127.0.0.1` ports, with a self-signed certificate made by `openssl` at start `[A]`, and Playwright ignores the certificate. The E2E build alone exposes a test hook, `window.__toheTest` `[A]`, that writes through the app's own Dexie: `liveQuery` sees only Dexie writes, not raw IndexedDB ones. No `fake-indexeddb` | Real browsers test the real IndexedDB; a Node fake would be a T3 dependency (`fake-indexeddb` 6.2.9) and tests a copy. HTTPS now matches dev and prod, and K5b needs it for the `__Host-` cookie and the API's `https://` origin (K8's config refuses `http:`) |
| H17 | JS budget | Measure only, as K6 S4: the build writes the JS bytes (raw and gzip) of `/play/hello` to `apps/play/dist/budget.json` and prints them. No limit until P1/P3 sets one | M0 done-when: "the JS budget for `/play` is measured and logged" |
| H18 | Decision record | As with K4, K8 and K11, the accepted packet is the record. A new living doc, `docs/architecture/play.md`, says what is: the routes, the frame seam and the session with its port, lock and restart. It also covers the store schema (H10), pause, errors, and what a game can reach. **A game reaches only its own save.** Messages carry no game id. The hub binds the session to the game id it loaded and answers only the first `hello`. So whichever document holds the port reaches only that game's save, including a game that navigates before its first `load`. If the owner prefers an ADR for H10, the master writes it before the build | One home per fact; the contract carries H5 and H9 |

### The game-frame seam under each Q-024 option (H4)

Everything outside `game-frame.ts` (H5–H18) is the same in every column. Option 4 builds like option 1.

| What the seam decides | Option 1: HTTP cache only | Option 2: hub stores and inlines (A3) | Option 3: per-game origin with its own service worker |
| --- | --- | --- | --- |
| Iframe `sandbox` | `allow-scripts` | `allow-scripts` | `allow-scripts allow-same-origin` |
| Document | `src` = `<games origin>/<id>/<version>/<entry>#hub=<hub origin>` | Online in K5a: `src` as option 1. K5c adds `srcdoc` from stored files, with a first script `history.replaceState(null, '', 'about:srcdoc#hub=…')`; whether the hub always inlines is decided with Q-024 | `src` = `https://<id>.<games domain>/<version>/<entry>#hub=<hub origin>` |
| Check on a window message from the frame | `event.source` is the frame (`event.origin` is `"null"`) | Same as option 1 | `event.source` is the frame **and** `event.origin` is the game's origin |
| Target origin of `init` | `"*"` (contract §6.2) | `"*"` | The game's origin |
| CSP of the game | Header from the games host (K9, K10 C3) | Header online; a meta CSP in `srcdoc` (K5c) | Header with `sandbox allow-scripts allow-same-origin` (K9, K10) |
| Work before K5a builds | None | None | An ADR and the contract's §6.1, §6.2 and §11, by the master; the games-domain setting replaces H3's default |
| Dev and E2E harness | One games origin | One games origin | One origin per game: a port per game in the harness, a host per game in Caddy (a K2 change) |
| Offline game files (K5c) | Nothing to build; no guarantee | Hub stores files in Cache Storage | The game's own service worker, provided by the SDK or the kit |

## Scope

**In:**

1. **`apps/play`** (`@toheplay/play`, private): H1–H18. Layout `[A]`:
   - `src/host/`: the frame seam, the session, the save queue, the lock, the restart;
   - `src/store/`: the store interface, with Dexie and in-memory versions;
   - `src/routes/`; `src/config.ts` (the games origin); `vite.config.ts` (H3's plugin);
   - `e2e/`: the harness, the Playwright config, the tests and the fixture games;
   - `scripts/`: H17's measurement.
   Scripts: `dev`, `build`, `typecheck`, `test` and `e2e`.
2. **`packages/contract`:** `SAVE_TIMEOUT_MS` (H9) and `readGameMessage` (H11), with tests. No schema change, and
   `SAVE_ERROR_CODES` stays as it is.
3. **`packages/game-sdk`:** the port flow (H5) and the save timeout (H9). Tests on Node with the real `MessageChannel`:
   - `init` with a port completes the handshake, and later traffic goes over it;
   - an `init` without a port is ignored;
   - window messages after `init` are ignored;
   - `save()` rejects with `save-timeout` after 10 s (fake timers) and ignores a late `saved`;
   - the existing tests still pass.
   Report the SDK's built size before and after.
4. **`packages/game-kit`:** its fake hub transfers the port (H5); its server serves every game if it does not yet
   (H15). Nothing else there. `pnpm conformance` still passes.
5. **Contract** `docs/architecture/contracts/game-contract.md`: §4.1, §4.3, §5, §6.2 for H5; §5 and §7 for H9. Nothing
   else normative changes. If the build shows the contract is wrong, stop and report.
6. **Docs:**
   - `docs/architecture/play.md` (H18), linked from `docs/architecture/overview.md`;
   - `docs/guides/development.md`, a section "Play": dev, `pnpm build` first so `games/*/dist` exists, the E2E run
     and its prerequisites, and where `budget.json` is.
7. **Root and CI:** a root script `pnpm e2e`; a CI job `e2e` that builds, installs the Playwright browsers (cached by
   version, `--with-deps` on `ubuntu-latest` only) and runs it in Chromium and WebKit. `turbo.json` outputs only if
   needed.
8. **Catalog:** H1's packages, exact versions. Playwright is already there from K10.

**Out:**

- Sync, device profiles on the server, the API client (K5b). No request to `/api` at all.
- Service worker, web manifest, install offer, offline game files, persistent storage (K5c; see "Later").
- Profile names and pickers, settings (locale, mute), the shelf design, i18n, design tokens, `packages/ui`.
- The games host and its image (K9).
- Any dependency other than H1's. A new one is a stop: report it.

## Paths you may change

`apps/play/**`, `packages/contract/**`, `packages/game-sdk/**`, `packages/game-kit/**` (H5 and H15 only),
`docs/architecture/contracts/game-contract.md` (§4.1, §4.3, §5, §6.2, §7 only), `docs/architecture/play.md`,
`docs/architecture/overview.md` (a link), `docs/guides/development.md`, `package.json` (scripts only),
`pnpm-workspace.yaml`, `pnpm-lock.yaml` (through pnpm only), `turbo.json`, `.github/workflows/ci.yml`.

## Done when

Run with Node 26 (`source ~/.nvm/nvm.sh && nvm use 26`):

- `pnpm install --frozen-lockfile` after the change, then `pnpm verify` and `pnpm conformance`, pass. Paste the tails.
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
  - `/play/nope` shows the not-found view.
- `apps/play/dist/budget.json` exists. Paste it.
- With the stack up (`pnpm stack:up`, `pnpm stack:ca`), `pnpm build`, and `pnpm --filter @toheplay/play dev`
  running, and **no API running**: `https://toheplay.localhost:8443/play/hello` plays `games/hello` in Chromium
  (Playwright against the dev URL is fine), and a reload keeps the taps. Stop the dev server and run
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

K5c is not a packet yet; it waits for Q-024. From the sources, it will need:

- **The Q-024 option's offline path** behind H4's seam (the table above): nothing (option 1), Cache Storage and
  `srcdoc` (option 2), or the game's service worker and per-game hosts (option 3).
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
- which Q-024 column was built;
- each deviation from this packet or the contract, and why;
- open questions.

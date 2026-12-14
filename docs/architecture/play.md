---
id: ARCH-play
title: The Play hub
status: accepted
date: 2026-12-13
sources:
  - docs/plans/m0-walking-skeleton/packets/k5a-play-hub.md
  - docs/architecture/contracts/game-contract.md
  - docs/architecture/contracts/save-sync.md
  - docs/decisions/0006-stack-baseline.md
  - docs/decisions/0008-one-origin-per-game.md
  - docs/decisions/0009-private-app-for-friends.md
  - docs/plans/m0-walking-skeleton/packets/k5c-offline.md
  - docs/research/2026-12-07-offline-game-files.md
---

# The Play hub

`apps/play` (`@toheplay/play`) is the Play zone at `/play` on the players' host: a React SPA that loads each game from
the game's own origin in a sandboxed iframe, runs the session of the
[Game Contract](contracts/game-contract.md) over a `MessagePort`, and keeps saves on the device. It is offline first:
a save is written on the device and answered, and nothing waits for the network. After one online visit the hub and
its games open offline, and the hub can be installed as a web app (see [Offline](#offline)). Sync with the server
(K5b) comes later. The decisions behind this page are those of
[packet K5a](../plans/m0-walking-skeleton/packets/k5a-play-hub.md) (H1–H19) and
[packet K5c](../plans/m0-walking-skeleton/packets/k5c-offline.md) (O1–O10), which are their record; this page says
what is.

## Stack and build

- Vite, React and React Router in data mode (`createBrowserRouter`, basename `/play`), and Dexie
  ([ADR-0006](../decisions/0006-stack-baseline.md)). JSX is compiled by Vite's own Oxc transform from
  `"jsx": "react-jsx"` in the app's `tsconfig.json`; there is no `@vitejs/plugin-react`, so no Fast Refresh.
- **Which games the hub knows.** At build, the module `virtual:toheplay/games` (`vite.config.ts`,
  `scripts/hub-games.ts`) reads every `games/*/game.json`, validates it against the contract's manifest schema, and
  gives the app each game's id, version, entry, title, capabilities and save budget. A bad manifest, or two games with
  one id, fails the build. There is no `catalog` module yet.
- **Where a game is served from.** One function, `gameOrigin(id)` in `src/config.ts`: `https://<id>.games.<host>`,
  where `<host>` is the page's host with its port ([ADR-0008](../decisions/0008-one-origin-per-game.md)). A build
  with `VITE_TOHE_GAME_ORIGINS`, a JSON object from game id to origin, uses that map instead; it must name an origin
  for every game, and two games never share one. Only the E2E build sets it. A game is never framed from the hub's
  own origin, where `allow-same-origin` would let it remove its own sandbox: `gameOrigin` throws, and the build
  refuses such a map when it knows the players' origin (`TOHE_PLAYERS_ORIGIN`).
- `pnpm --filter @toheplay/play build` checks that the E2E test hook is not in the build and that the service worker
  lists every built file and nothing else (`scripts/check-dist.ts`), and writes the JavaScript `/play/hello` ships,
  raw and gzip, to `apps/play/dist/budget.json` (`scripts/measure-js.ts`). It measures only; no limit is set yet.

## Routes

| Path | Shows |
| --- | --- |
| `/play/` | Every game the hub knows, one link each |
| `/play/<id>` | The game: a slim top bar (a link to `/` and the game's title) and the frame filling the rest |
| anything else, or an unknown id | A short not-found view with a link to `/` |

Copy is Vietnamese only, `lang="vi"`, and placeholder until P1 designs the shelf.

## The frame

One module, `src/host/game-frame.ts`, is the only code that touches the game's iframe:

- `sandbox="allow-scripts allow-same-origin"`. The frame is cross-origin to the hub, so the game keeps its own origin,
  never the hub's ([Game Contract §6.1](contracts/game-contract.md#61-the-sandbox-g4-changed-by-adr-0008)).
- `src` is `<game origin>/<version>/<entry>#hub=<hub origin>`.
- A window message counts only when its `source` is the frame's window **and** its `origin` is the game's.
- `init` is posted to the game's origin, with a `MessagePort` transferred.
- It counts the frame's `load` events: a second one means the game navigated its own frame.

The games host serves each game's files with the headers of `packages/game-kit/src/headers.ts`: the same sandbox in
the CSP, `frame-ancestors` set to the players' origin, and `X-Robots-Tag: noindex`.

## A session

A session runs from `init` until its frame is removed (`src/host/session.ts`):

1. The hub creates the frame and starts the 10-second handshake clock. In parallel it runs `beforeInit(gameId)`
   (`src/host/before-init.ts`), which resolves at once; K5b fills it with the pull before play.
2. It takes the first window `hello` that passes the frame's check and names the game's id and version. It waits
   for `beforeInit`, or 2.5 s (`PULL_BEFORE_INIT_MS`), whichever is first.
3. It reads the record, remembers its `version` (0 when there is none), and sends `init`: a seed from
   `crypto.getRandomValues`, the record's data or `null`, `locale: "vi"`, `muted: false`. From then on every
   message, both ways, goes over the port; later window messages from the frame are ignored.
4. On `ready` the clock stops. A page hidden at that moment gets `pause` right after it.

Without `ready` within 10 s the hub closes the port and shows an error with "Thử lại". Offline, it says the game
needs the network to open the first time.

**What a game reaches.** Only its own save, and its own storage on its own origin. Messages carry no game id: the
hub binds the session to the game it loaded and answers only the first `hello`, so whichever document holds the port
reaches only that game's save.

### Saves

Every game message is read by `readGameMessage` in `packages/contract`: a message, a refused `save` (answered with
`invalid` or `too-large`), or nothing. A `save` from a game whose manifest does not declare `save` is answered
`not-declared`. Accepted saves are written one at a time per session; while one is written, a newer one replaces any
that waits, and each replaced save is answered with the outcome of the one that replaced it.

Each write is one Dexie transaction ([save sync §7](contracts/save-sync.md#7-client-rules-the-play-app-k5), rules 1 and
2). When the record's `version` is still the one the session expects, the write replaces `data`, raises `version`, keeps
`base` and sets `unpushed`; the session takes the new version before the write is even issued, and rolls it back if the
transaction aborts. Issued, not committed: Dexie 4's `liveQuery` shows a write to watchers in the same tab as soon as it
is issued (its optimistic updates), so a later step would let the watcher take the session's own write for a change
underneath and restart the game (`src/store/write-save.ts`, shared by both stores). When the version has moved on, the
save is set aside (`stale-session`) and the hub asks for a restart. Either way the save is stored and answered `ok`. A
failed write answers `storage-failed`. There is no network call on this path.

### Watching, and the restart

While a session runs, Dexie's `liveQuery` watches its record and the device's profile, and sees other tabs' writes.
The hub asks for a restart (rule 10) when the record's `version` is above the one the session expects, when the
record disappears (only a record the session has seen, at `init` or through the watcher, can disappear), or when the
device's profile changes its id or is removed.

The restart (`src/host/controller.ts`) is one function, idempotent per session: it ends the session, waits for the
saves it accepted, and starts the game in a new frame with a new `init` carrying the record's current save, with one
quiet line, "Đã cập nhật bản lưu.". A hidden page never restarts; it restarts when it is visible again. Each session
ended this way counts once; a fourth restart within a minute shows the error view.

A second `load` of the frame (the game navigated itself) ends the session and shows "Trò chơi đã dừng." with
"Thử lại".

### One session per game across tabs

Before it creates the frame, the hub asks for the Web Lock `tohe-session:<profileId>:<gameId>` and holds it until the
player leaves the route, across restarts; on leaving, it releases the lock once the session's accepted saves are
stored. While another tab holds it, the page says "Trò này đang mở ở một thẻ khác."
and waits in the lock's queue; the game starts by itself when the lock is granted. Without `navigator.locks` the hub
runs unlocked, and rule 2 still guards the record.

### Pause and resume

The hub sends `pause` when the page becomes hidden and `resume` when it is visible again; never before `ready`, and
never two `pause`s in a row.

## Offline

Two service workers, written by hand with no library (K5c, O1), make a game opened once play offline: the hub's,
which opens the hub, and the game's own, on the game's origin, which serves the game's files
([Game Contract §11](contracts/game-contract.md#11-a-game-must-and-must-not-protocol-1)). The hub's worker never sees a
game's requests: the game is on another origin.

**The hub's worker** (`src/sw/hub-worker.ts`, O2, O3):

- The build writes it as `/play/sw.js`, scope `/play/` (`scripts/web-app.ts`, `scripts/hub-sw.ts`), with the list of
  every built file but source maps and dotfiles, and a cache named `tohe-play:<hash of the build>`. `check-dist`
  fails a build whose worker misses a built file, lists one the build does not hold, or names its cache by another
  hash.
- The page registers it after `load`, in a build only (`src/sw/register.ts`); `vite` in dev has none. A failure is a
  console warning: the hub works online.
- On install it stores every listed file, revalidated with the server (`cache: 'no-cache'`). From that cache it
  answers a `GET` of a listed file with that file, and any other navigation inside `/play/` with `index.html`; from
  the network only when an entry is gone. It never answers `/`, `/api/**`, `/ws`, `/play` without a slash (outside
  its scope), another host, or a method other than `GET`. On activate it deletes the hub's older caches.
- **Updates** `[A]`: it never calls `skipWaiting`. A new build's worker installs and waits until no page of the old
  one is open, so a running game never gets new code in the middle of a session; the hub takes it on the next start.
- The hub knows one version of each game, from its build. A game whose new version the hub frames has to be opened
  online once more; until then the hub says it needs the network to open the first time.

**An old hub keeps running.** The hub's pages come from the cache first, and a new worker waits. So a device runs
the build it first stored until every `/play/` page and the installed app are closed, then starts the new one on the
next open; a phone that keeps the app in the background can stay on the old build for days `[A]`. Meanwhile:

- it frames the game versions its build knows. If the games host has dropped one of them, that game opens only from
  the device's game cache, and not at all on a device that never stored it;
- it calls the API with the requests of its own build. Once K5b syncs, an API that changed underneath can refuse
  them.

Nothing more is built for this: the API need not stay compatible with an older hub, and the hub shows no "too old"
message. The owner, 2026-12-14: "không cân quan tâm hub cữ, giả định luôn là user sẽ vao từ đâu và cài PWA từ đầu"
(do not care about old hubs; assume players always come in and install the PWA from the start). Closing every
`/play/` page and the app takes the new build.

Whatever happens, local saves stay safe as [save sync §7](contracts/save-sync.md#7-client-rules-the-play-app-k5)
requires: a refused or failed push keeps the save on the device (rules 11 to 13), and nothing here deletes a record.

**What the players' host must send** (K9): `/play/sw.js`, `/play/index.html` and every route the SPA answers with
it, `/play/manifest.webmanifest` and `/play/icons/*` with `Cache-Control: no-cache`, so the browser revalidates them
and finds a new build (as O8 does for a game's worker); `/play/assets/*`, whose names carry a content hash, may be
cached for a year, `immutable`. `/play/manifest.webmanifest` is served as `application/manifest+json`.

**Install** (O9): the build writes `manifest.webmanifest` (name "Tò He", `start_url` and `scope` `/play/`, `display`
`standalone`) and placeholder icons `[A]`, 192 and 512 px in the manifest and a 180 px `apple-touch-icon`, drawn by
`scripts/png.ts` with no dependency. `index.html` links them, with a `theme-color`. The start URL is `/play/`, not
`/play`: a start URL outside the scope makes browsers drop the scope.

**Not yet:**

- the measurement on a real iPhone, which needs a deployed host with a real certificate (K9; K5c, O10);
- a clean-up of older versions' game caches (O6).

## Data on the device

One Dexie database, `tohe-play`, version 1 (`src/store/dexie.ts`), with the field names of
[save sync §7](contracts/save-sync.md#7-client-rules-the-play-app-k5):

| Store | Key and indexes | Fields |
| --- | --- | --- |
| `records` | key `[profileId+gameId]`, index `unpushed` | `data`, `base` (a server revision or `null`), `unpushed` (`1` or `0`), `version` (raised by every change of `data`), `bytes`, `updatedAt` |
| `setAside` | key `++id`, index `[profileId+gameId]` | `data`, `keptAt`, `reason`: `stale-session` (rule 2), `conflict` (rule 8), `switched-profile` ([ADR-0009](../decisions/0009-private-app-for-friends.md), decision 7) |
| `meta` | key `key` | `profile` = `{ id, username, server }` |

- `setAside` keeps the newest 3 saves per profile and game: setting a fourth aside drops the oldest in the same
  transaction. Nothing in it is ever pushed. Every set-aside save goes through the store, which applies the cap: rule 2
  inside `writeSave`, and the store's `setAside(...)` for K5b's rule 8 and the profile switch.
- A device holds one profile or none (ADR-0009, decision 3). On the first visit the hub creates one locally:
  `crypto.randomUUID()`, `username: null`, `server: 'local'`. It stays `local` until K5b's entry flow succeeds.
- K5a writes `data`, `version` and `unpushed: 1`, and keeps `base` (`null` for a new record); it never pushes.
- A new key or index is a new Dexie version with an upgrade function, never an edit of version 1. Fields that are not
  indexed need no new version.

The store sits behind an interface (`src/store/types.ts`), with an in-memory version for the unit tests.

## Tests

- **Unit, on Node** (`pnpm --filter @toheplay/play test`): the session with a fake frame and Node's real
  `MessageChannel`, the save queue, rule 2 and the set-aside cap, the watcher and the restart (one count per session
  end, none while hidden, the cap), the lock, the frame's checks and the build's game list.
- **Unit, on Node**, for offline and install: the hub's worker with a fake scope, caches and network (what it answers
  and what it leaves to the network), `check-dist` on a build whose worker misses a file, the manifest and the icons.
- **End to end** (`pnpm e2e`, `apps/play/e2e/`): the whole hub with `games/hello` and fixture games in Chromium and
  WebKit, served over HTTPS on `127.0.0.1` with a self-signed certificate, a port per game. The E2E build alone
  exposes `window.__toheTest`, which reads and writes through the app's own Dexie. `e2e/offline.spec.ts` visits
  `/play/hello` online, waits for both workers, then goes offline and opens it in a new page: the hub and `hello` are
  served by their workers and a tap is stored in IndexedDB; a second test does the same after closing the browser and
  opening it again on the same profile. How to run it: [development guide, Play](../guides/development.md#play).

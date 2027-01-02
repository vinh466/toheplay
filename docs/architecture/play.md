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
  - docs/decisions/0010-first-level-game-hosts.md
  - docs/decisions/0011-schemas-under-one-prefix.md
  - docs/plans/m0-walking-skeleton/packets/k5c-offline.md
  - docs/plans/m0-walking-skeleton/packets/k5b-play-sync.md
  - docs/architecture/identity.md
  - docs/research/2026-12-07-offline-game-files.md
---

# The Play hub

`apps/play` (`@toheplay/play`) is the Play zone at `/play` on the players' host: a React SPA that loads each game from
the game's own origin in a sandboxed iframe, runs the session of the
[Game Contract](contracts/game-contract.md) over a `MessagePort`, and keeps saves on the device. It is offline first:
a save is written on the device and answered, and nothing waits for the network. After one online visit the hub and
its games open offline, and the hub can be installed as a web app (see [Offline](#offline)). An invited player
enters once, online, at `/play/join`, and the hub copies saves to the server and back, never in the play path (see
[Sync](#sync)). The decisions behind this page are those of
[packet K5a](../plans/m0-walking-skeleton/packets/k5a-play-hub.md) (H1–H19),
[packet K5c](../plans/m0-walking-skeleton/packets/k5c-offline.md) (O1–O10) and
[packet K5b](../plans/m0-walking-skeleton/packets/k5b-play-sync.md) (B1–B13), which are their record; this page says
what is.

## Stack and build

- Vite, React and React Router in data mode (`createBrowserRouter`, basename `/play`), and Dexie
  ([ADR-0006](../decisions/0006-stack-baseline.md)). JSX is compiled by Vite's own Oxc transform from
  `"jsx": "react-jsx"` in the app's `tsconfig.json`; there is no `@vitejs/plugin-react`, so no Fast Refresh.
- **Which games the hub knows.** At build, the module `virtual:toheplay/games` (`vite.config.ts`,
  `scripts/hub-games.ts`) reads every `games/*/game.json`, validates it against the contract's manifest schema, and
  gives the app each game's id, version, entry, title, capabilities and save budget. A bad manifest, or two games with
  one id, fails the build. There is no `catalog` module yet.
- **Where a game is served from.** One function, `gameOrigin(id)` in `src/config.ts`: `https://game-<id>.<host>`, where
  `<host>` is the page's host with its port, one level below it ([ADR-0008](../decisions/0008-one-origin-per-game.md);
  the shape, [ADR-0010](../decisions/0010-first-level-game-hosts.md)). It is `http://` when the hub itself is, which only
  `*.localhost` may be ([ADR-0020](../decisions/0020-uat-and-dev-on-this-machine.md) §5). The players' host frames only
  the known games' origins: its CSP's `frame-src` lists them, from the chart's `knownGames` (`TOHE_GAME_ORIGINS` of the
  `web` image; ADR-0010, decision 5). A build with `VITE_TOHE_GAME_ORIGINS`, a JSON object from game id to origin, uses that map
  instead; it must name an origin for every game, and two games never share one. Only the E2E build sets it. A game is
  never framed from the hub's own origin, where `allow-same-origin` would let it remove its own sandbox: `gameOrigin`
  throws, and the build refuses such a map when it knows the players' origin (`TOHE_PLAYERS_ORIGIN`).
- `pnpm --filter @toheplay/play build` checks that the E2E test hook is not in the build and that the service worker
  lists every built file and nothing else (`scripts/check-dist.ts`), and writes the JavaScript `/play/hello` ships,
  raw and gzip, to `apps/play/dist/budget.json` (`scripts/measure-js.ts`). It measures only; no limit is set yet.

## Routes

| Path | Shows |
| --- | --- |
| `/play/` | The shelf: the last game played across the first screen with **Continue**, a link to `/play/me` with the username, **Invite**, the install card, and a tile per other game |
| `/play/<id>` | The game: a top bar ("‹ Games" back to `/play/`, the game's title, the sound switch) and the frame filling the rest; a game with `screen: "whole"` has all of it while it runs (below) |
| `/play/invite` | A link for a friend, to the shelf or to one game: with an invite from a player who may make them (`canInvite`), for friends with an account from everyone else |
| `/play/join` | The entry flow: the name and the button to sign in; with an invite, a username first (see [Sync, Entering](#entering)) |
| `/play/auth` | The provider's way back: finishes the sign-in, then the game the link named, or the shelf (see [Sync, Entering](#entering)) |
| `/play/me` | The profile: the username, signing this device out, and deleting the profile |
| anything else, or an unknown id | "There is no such page." with "‹ Games" back to `/play/` |

**The gate** ([save sync §7](contracts/save-sync.md#7-client-rules-the-play-app-k5), rule 3): until the device
holds its profile on the server (`meta.profile.server` is `created`), every path shows `/play/join`, and no game
starts; `/play/auth` alone is let through, so the provider's redirect can finish. A link to a game
(`/play/<id>`, with or without `#invite=<code>`) is not lost on the way: the gate hands its id to `/play/join`, and it waits in
`sessionStorage` for the way back from the provider (`src/routes/wanted-game.ts`); only an id the build knows is kept.
`join`, `auth`, `invite` and `me`, like the
build's folders `assets` and `icons`, are not available as game ids: the build
fails on a game that takes one (`RESERVED_GAME_IDS`, `scripts/hub-games.ts`).

Copy is English only, `lang="en"` ([ADR-0023](../decisions/0023-english-first-vietnamese-in-the-game.md)). The look, the shelf, the top bar, the install card and the final copy
are specified in [The look](look.md); the colours, the font and the shared styles come from `packages/ui`. The router's
basename is `/play/`, so a link to the shelf is `/play/`, inside the hub worker's scope.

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

1. The hub creates the frame and starts the 10-second handshake clock. In parallel it runs `beforeInit(gameId)`, the
   sync engine's pull before play (see [Sync](#sync)).
2. It takes the first window `hello` that passes the frame's check and names the game's id and version. It waits
   for `beforeInit`, or 2.5 s (`PULL_BEFORE_INIT_MS`), whichever is first.
3. It reads the record, remembers its `version` (0 when there is none), and sends `init`: a seed from
   `crypto.getRandomValues`, the record's data or `null`, the `locale` kept on the device, and the settings now, `muted` and `theme`.
   From then on every message, both ways, goes over the port; later window messages from the frame are ignored.
4. On `ready` the clock stops. A setting that changed since `init` is sent right after it, then a page hidden at that
   moment gets `pause`.

**Settings** ([ADR-0013](../decisions/0013-theme-settings-orientation.md); `src/host/settings.ts`). The theme follows
the device (`prefers-color-scheme`), as the hub's own colours do; the sound switch in the top bar ("Sound off" /
"Sound on") sets `muted`, kept per device in `localStorage` (`toheplay.muted`) and shared with other tabs. After
`ready`, each change goes to the game as `settings`, never a repeat. A game's own switch (`sound`) sets the same
`muted`.

**An invite** ([ADR-0024](../decisions/0024-an-invite-from-inside-a-game.md)). On `invite` the controller pauses the game and the
route shows `InviteSheet` over it, with a link to that game; closing it or "back" resumes the game. A restart waits until then.

**Language** (ADR-0023). `locale` is `en` until a game sends `language`; the choice is kept per device in `localStorage`
(`toheplay.locale`), for every game. The hub ends the session as a restart does, and opens the game again in a new frame,
without a notice and without counting it.

**Orientation** (ADR-0013; `src/host/orientation.ts`). The hub never locks the screen. A game that declares
`portrait` or `landscape`, on a phone held the other way (a coarse pointer and a short side under 500 px `[A]`), is
covered with "Turn your phone upright to play." or "Turn your phone sideways to play." and paused, as a hidden page is; turned back, it
resumes.

**The whole screen** ([ADR-0018](../decisions/0018-a-game-may-hold-the-whole-screen.md)). A game with
`screen: "whole"` has a frame as large as the window from the start, so its size never changes. While it opens, the
player sees the game's own loading; only after 3 s (`SLOW_MS`) `[A]` does the hub show its top bar, with the way out, and
"Opening…". The bar is there too whenever the hub itself speaks.

- **"Back"** (`src/host/back.ts`) reaches the hub only while going back stays on the page, so the hub keeps one spare
  entry in the history from `ready` on. A "back" uses it up; it is put back at once, and the game is asked. So the next
  "back" is heard too and, while the game holds the screen, never leads past the shelf, also when the game was opened by
  its own address. While an answer is on its way, a second "back" does nothing. Leaving, by the bar as well, steps off
  the spare entry and puts the shelf in the game's place, so the way back from the shelf is not the game.
- A browser may pass over a spare entry that was made without a touch since the last one. "Back" then leaves without
  asking, and nothing is lost. What a phone does is not tried yet `[A]`.
- **No answer within a second:** the bar slides in over the game and takes the keyboard; "The game does not answer." is
  said to a screen reader. It goes when the answer comes after all.
- **Leaving**, by the game's `leave` or by "back", waits until the saves sent before it are stored, 2 s at most
  (`LEAVE_WAIT_MS`) `[A]`; a save that takes longer is still stored.
- **The insets** (`src/host/insets.ts`) come from CSS, which alone knows `env(safe-area-inset-*)`: one unseen box
  per side, as high as its value, and a `ResizeObserver` on them.

Without `ready` within 10 s the hub closes the port and shows an error with "Try again". Offline, it says the game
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
notice, "Your newest save is here.", for 4 s (`NOTICE_MS`). A hidden page never restarts; it restarts when it is visible again. Each session
ended this way counts once; a fourth restart within a minute shows the error view.

A second `load` of the frame (the game navigated itself) ends the session and shows "The game has stopped." with
"Try again".

### One session per game across tabs

Before it creates the frame, the hub asks for the Web Lock `tohe-session:<profileId>:<gameId>` and holds it until the
player leaves the route, across restarts; on leaving, it releases the lock once the session's accepted saves are
stored. While another tab holds it, the page says "This game is open in another tab."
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
`scripts/png.ts` with no dependency. `index.html` links them, with two `theme-color` tags, the light and the dark page
(look §3); the manifest takes the light page as its colours. The fonts are built files, so the worker stores them
too. The start URL is `/play/`, not
`/play`: a start URL outside the scope makes browsers drop the scope.

**Not yet:**

- the measurement on a real iPhone, which needs a deployed host with a real certificate (K9; K5c, O10);
- a clean-up of older versions' game caches (O6).

## Data on the device

One Dexie database, `tohe-play`, version 1 (`src/store/dexie.ts`), with the field names of
[save sync §7](contracts/save-sync.md#7-client-rules-the-play-app-k5):

| Store | Key and indexes | Fields |
| --- | --- | --- |
| `records` | key `[profileId+gameId]`, index `unpushed` | `data`, `base` (a server revision or `null`), `unpushed` (`1` or `0`), `version` (raised by every change of `data`), `bytes`, `updatedAt`; sync's own, not indexed: `pushedAt`, `inFlight`, `refusedVersion`, `notFoundVersion` (see [Sync](#sync)) |
| `setAside` | key `++id`, index `[profileId+gameId]` | `data`, `keptAt`, `reason`: `stale-session` (rule 2), `conflict` (rule 8), `switched-profile` ([ADR-0009](../decisions/0009-private-app-for-friends.md), decision 7) |
| `meta` | key `key` | `profile` = `{ id, username, server }` |

- `setAside` keeps the newest 3 saves per profile and game: setting a fourth aside drops the oldest in the same
  transaction. Nothing in it is ever pushed. Every set-aside save goes through the store, which applies the cap: rule 2
  inside `writeSave`, and the store's `setAside(...)` for K5b's rule 8 and the profile switch.
- A device holds one profile or none (ADR-0009, decision 3). On the first visit the hub creates one locally:
  `crypto.randomUUID()`, `username: null`, `server: 'local'`. It stays `local` until K5b's entry flow succeeds.
- The hub's write (rule 2) replaces `data`, raises `version`, sets `unpushed: 1`, and keeps `base` (`null` for a new
  record) and sync's own fields; only the sync engine pushes.
- A new key or index is a new Dexie version with an upgrade function, never an edit of version 1. Fields that are not
  indexed need no new version.

The store sits behind an interface (`src/store/types.ts`), with an in-memory version for the unit tests.

## Sync

The client half of [save sync](contracts/save-sync.md) and of the identity flows
([identity §4](identity.md#4-flows)), in `src/sync/` (packet K5b). One engine per page makes every server call about
saves (`engine.ts`), never in the play path: a game's save is answered once it is in IndexedDB (rule 1), and the
engine learns of it by watching the `unpushed` index with Dexie's `liveQuery`, which sees every tab's writes. It runs
only while the device holds its profile on the server, and stops when the device holds none.

**The API client.** `packages/api-client` (`@toheplay/api-client`): types generated from the checked-in
`apps/api/openapi.json` by its own script (`pnpm --filter @toheplay/api-client generate`; a test fails while they are
stale), and a thin `fetch` wrapper with the operations the hub calls. Bodies are strings, so the browser always sends
`Content-Length` (save sync §3.1, check 2); `credentials: 'same-origin'`; a request times out after 10 s `[A]`; every
outcome, an error included, is a value.

**Locks** (Web Locks; without `navigator.locks` the page keeps the same locks in memory, a guard inside the tab only
`[A]`, and rule 2 and the server's compare-and-set still guard the data across tabs):

| Lock | Held for |
| --- | --- |
| `tohe-sync`, shared | Each request of the sync engine. Once granted, a request for a profile the device no longer holds is not sent |
| `tohe-sync`, exclusive | One redemption, from its request to the profile it writes: no other request of the device is in flight meanwhile, in any tab, so no answer for the old profile lands a cookie after the new one |
| `tohe-push:<profileId>:<gameId>` | One push, from the transaction that reads the record to the answer applied, rule 8's `GET` included (rule 4) |

**Numbers** (`src/sync/numbers.ts`):

| What | Value | Rule |
| --- | --- | --- |
| Spacing: two push starts of one profile and game, retries and re-pushes included | 20 s (`PUSH_SPACING_MS`) | 4 |
| `keepalive` bodies in flight at once, this body included, for a flush when the page hides | 64 KiB | 5 |
| The wait before `init` for the pull before play | 2.5 s (`PULL_BEFORE_INIT_MS`) | 6 |
| Back-off after a `5xx`, a network error or a timeout: full jitter over `min(5 min, 1 s × 2^(n−1))`, never sooner than the spacing | 1 s doubling, cap 5 min `[A]` | 11 |
| After a `429`, for every game of the profile (the server's limit is per profile) | at least `Retry-After`; 60 s when it has none `[A]` | 11 |
| After a `403` (a configuration fault: the origin), logged once; an `online` event does not end it | 5 min | — |

**How it pushes** (rules 4, 5, 7, 8, 11 to 13):

- A push reads `data`, `base` and `version` in one transaction, writes `pushedAt` and keeps the exact body it will send
  in `inFlight` before the request leaves. A save after a quiet 20 s goes at once; a newer save replaces a waiting
  one. Offline (`navigator.onLine` false), the engine waits for `online`, which also ends a back-off at once, but not a
  `Retry-After`, a `403`'s wait or the spacing.
- **`200`** (rule 7): `base` becomes the revision; the record is pushed only if its `version` is still the one sent.
- **`409`** (rule 8), by the record's `base`: a number takes the `409`'s revision and pushes again; `revision: null`
  pushes again with a `null` base and keeps the record's base; a `null` base fetches the server's save, sets the local
  one aside (`conflict`) and takes the server's, `version` raised (rule 10 restarts a running game). If that `GET`
  answers `404`, it pushes again with a `null` base.
- **No usable answer** (a network error, a timeout, a `5xx`, a `429`, a `403`): the same body again, before any newer
  save, also after a reload (rule 11). The answers that clear `inFlight` are `200`, `409`, `400`, `404` and `413`.
- **`400` or `413`** (rule 12): `refusedVersion` is that version; the record is not pushed again until the game saves
  something newer.
- **`404`** (rule 13): the engine asks `GET /api/identity/me`. A device that no longer holds the profile sets the
  profile's unpushed saves aside (`switched-profile`), deletes its records and removes `meta.profile`, so the hub shows
  `/play/join`. A profile still held means the server does not know the game: `notFoundVersion` is the game version
  the hub frames (`''` for a game the build does not frame), and one more push goes at the next app start, or when the
  hub frames another version. A `404` on the list of saves asks the same.
- **When the page hides** (rule 5): on `visibilitychange` to `hidden`, every waiting save goes now on the normal path
  with `keepalive`, ignoring only the spacing. On `pagehide`, the page may freeze before IndexedDB or a lock answers, so
  each waiting save goes from the engine's memory copy (refreshed after every commit), unlocked, skipping a game whose
  push is running or a version already in flight; `pushedAt` is written after, best effort. A flush goes only if its body and every `keepalive` body
  in flight fit in 64 KiB; otherwise the save waits for its next start.

**How it pulls** (rules 6 and 9): at app start, on `online` and when the page becomes visible, one pass at a time in
the page, the engine lists the profile's saves and fetches each game whose server revision is above the record's
`base` (`null` as 0). Before a game starts, `beforeInit(gameId)` fetches that one game, or pushes it first when it is
unpushed with a `null` base, so rule 8 resolves before `init`; a pass already running answers for the game instead,
so a game opened cold costs one list and one fetch. It is skipped offline, and at 2.5 s the hub stops waiting but
nothing is aborted. A fetched save is written in one transaction only if the record is still not unpushed and its `base` below the
revision (rule 9). A `404` on a fetch means nothing to take.

### Entering

`/play/join` and `/play/auth` ([identity §4.1, §4.4](identity.md#41-sign-in-and-enter); ADR-0012;
`src/sync/entry.ts`, `src/routes/join.tsx`, `src/routes/auth.tsx`):

- **Signing in.** "Sign in with Google" posts `/api/identity/sign-in/start` and sends the browser to the provider's
  URL it answers. The provider sends it back to `/play/auth?code=…&state=…`; `main.tsx` takes that query and removes
  it with `history.replaceState` before the router starts (TH-39), and the screen posts it to
  `/api/identity/sign-in/finish` once per page load. No page of the hub sends a `Referer`
  (`<meta name="referrer" content="no-referrer">`).
- **An invite** comes from a link (`#invite=<code>`, read and removed at once). It asks for a username, checked 500 ms after the last key `[A]`; after an `invalid_or_expired`
  the screen stops checking that code. "Continue with Google" keeps the invite and the username in the tab's
  `sessionStorage` `[A]` for the provider's round trip; the finish reads them once and removes them, and sends them
  only then. Without an invite the start drops any kept one. The server makes the profile's id.
- **The finish** runs alone, under `tohe-sync` exclusive, from the request to the profile it writes, so no request of
  the old profile is in flight meanwhile. It is never retried: the provider's code is single use, so "Try again" starts
  a new sign-in from `/play/join`, with the invite and the username offered again (a new username after
  `username_taken`).
- **A switch** (ADR-0009 §7): on a device holding a profile, `/play/join` says that signing in with another account
  makes that profile leave the device, that it comes back by signing in with its own account, and how many of its saves
  are not synced. On success, one transaction sets that profile's unpushed saves aside (`switched-profile`, the cap of 3
  applies), deletes its records and writes the new `meta.profile`; the watcher restarts a running game, and the pull
  fetches the new profile's saves.
- Outcomes: the game the link named, or the shelf; "This page is not available" and another account to try (`no_profile`,
  ADR-0022); the
  sign-in did not finish (`sign_in_failed`); a taken username; "This invite link no longer works. Ask for a new one."; a
  malformed code or username; a `429` with its wait; anything else, "the network is needed".

`/play/me` signs this device out (`POST /api/identity/me/sign-out`, [identity §4.3](identity.md#43-sign-out)): the
server deletes the device first, so without the network the device stays signed in; then one transaction sets the
profile's unpushed saves aside and removes `meta.profile`, and the gate shows `/play/join`. It also deletes the profile
once the player types its username (`POST /api/identity/me/delete`): the hub then deletes the profile's records and
set-aside saves and `meta.profile`. There is no sync indicator: sync is invisible when it works.

## Tests

- **Unit, on Node** (`pnpm --filter @toheplay/play test`): the session with a fake frame and Node's real
  `MessageChannel`, the save queue, rule 2 and the set-aside cap, the watcher and the restart (one count per session
  end, none while hidden, the cap), the lock, the frame's checks and the build's game list.
- **Unit, on Node**, for offline and install: the hub's worker with a fake scope, caches and network (what it answers
  and what it leaves to the network), `check-dist` on a build whose worker misses a file, the manifest and the icons.
- **Unit, on Node**, for sync (`test/sync-engine.test.ts`, `test/entry.test.ts`): the engine and the entry flow against
  the in-memory store, a fake API that keeps saves by save sync §4, and fake timers; each of rules 3 to 9 and 11 to 13
  is named in a test.
- **End to end** (`pnpm e2e`, `apps/play/e2e/`): the whole hub with `games/hello` and fixture games in Chromium and
  WebKit, served over HTTPS on `127.0.0.1` with a self-signed certificate, a port per game, with its own API, a
  throwaway PostgreSQL and the mock sign-in provider (ADR-0012 §8). Every test first lets a new player in through
  `/play/join` and the mock's login form, as a new account. `e2e/sync.spec.ts` is M0's
  end-to-end proof: a save made offline reaches `tohe_saves.saves` after reconnecting; a push with no answer is retried
  after a reload; a lost record comes back from the pull before play; a second browser signing in with the same account
  starts from the first one's save; a switch sets the old profile's unpushed save aside; signing out sends the device
  to `/play/join` and signing in again brings the profile back; the redirect's query leaves the address at once. The E2E build alone exposes `window.__toheTest`, which reads and
  writes through the app's own Dexie. `e2e/offline.spec.ts` visits `/play/hello` online, waits for both workers, then
  goes offline and opens it in a new page: the hub and `hello` are served by their workers and a tap is stored in
  IndexedDB; a second test does the same after closing the browser and opening it again on the same profile. How to run
  it: [development guide, Play](../guides/development.md#play).

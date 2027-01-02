---
id: ARCH-game-contract
title: Game Contract, protocol 1
status: accepted
date: 2026-12-07
sources:
  - docs/plans/m0-walking-skeleton/packets/k4-game-contract.md
  - docs/decisions/0002-architecture-backbone.md
  - docs/decisions/0006-stack-baseline.md
  - docs/decisions/0008-one-origin-per-game.md
  - docs/decisions/0010-first-level-game-hosts.md
  - docs/decisions/0013-theme-settings-orientation.md
  - docs/decisions/0018-a-game-may-hold-the-whole-screen.md
  - docs/research/2026-12-07-offline-game-files.md
  - docs/plans/m0-walking-skeleton/packets/k5c-offline.md
  - archive/v1/tohe-PRD.md
  - https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Elements/script (read 2026-12-07)
  - https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Attributes/crossorigin (read 2026-12-07)
  - https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Elements/iframe (read 2026-12-07)
  - https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Origin (read 2026-12-07)
  - https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Access-Control-Allow-Origin (read 2026-12-07)
  - https://developer.mozilla.org/en-US/docs/Web/API/Window/postMessage (read 2026-12-07)
  - https://html.spec.whatwg.org/multipage/webappapis.html#fetch-a-single-module-script (read 2026-12-07)
  - https://html.spec.whatwg.org/multipage/browsers.html#sandboxed-navigation-browsing-context-flag (read 2026-12-07)
  - https://tc39.es/ecma262/#sec-function-properties-of-the-math-object
---

# Game Contract, protocol 1

The only interface between a game and the platform ([ADR-0002](../../decisions/0002-architecture-backbone.md), rules 2
and 3). This page is the spec of protocol 1; the schemas in `packages/contract` implement it, and the examples below
are tested against them (`packages/contract/test/schemas.test.ts`). It describes what is, not progress: status lives in
[the M0 plan](../../plans/m0-walking-skeleton/plan.md).

## 1. Scope

- **Protocol 1 is the minimum of the walking skeleton:** a manifest, a handshake, `save()`, and pause and resume, over
  `postMessage`. The decisions G1–G7 behind it were accepted by the owner on 2026-12-07
  ([packet K4](../../plans/m0-walking-skeleton/packets/k4-game-contract.md#decisions-for-the-owner)). G4 and G5 (the
  sandbox and the origin checks) were changed by [ADR-0008](../../decisions/0008-one-origin-per-game.md) on 2026-12-13
  (§6).
- **The source is v1, cut down.** The v1 contract also carried scores, rooms, entries, themes, orientation, identity
  levels and asset packs (v1 PRD §10.1). Each comes back with its feature, as an additive change (§10).
- **The schemas are written with `zod/mini`**, Zod 4's tree-shakable API, so the SDK that imports them stays small
  ([ADR-0006](../../decisions/0006-stack-baseline.md)). The hub uses the same schemas.
- **Where the code lives:**

  | Path | What |
  | --- | --- |
  | `packages/contract` | Zod schemas (`zod/mini`) of the manifest and every message, the constants, the inferred types |
  | `packages/contract/schema/game-manifest.schema.json` | The manifest's JSON Schema, generated (`pnpm --filter @toheplay/contract generate:schema`) |
  | `packages/game-sdk` | What a game imports: `connect()` and the session |
  | `packages/rules` | The pure `Rules<State, Move>` interface and the seeded PRNG (§9) |
  | `games/hello` | The technical reference game ([its page](../../product/games/hello.md)) |

## 2. What a game is

A game is a folder of static files (G1, from v1 PRD §10.1):

- served from the game's own origin, `https://game-<id>.<players' host>`, one level below the players' host, at
  `/<version>/` ([ADR-0010](../../decisions/0010-first-level-game-hosts.md), decision 1, which replaced the shape of
  [ADR-0008](../../decisions/0008-one-origin-per-game.md), decision 1); in dev the origin is
  `https://game-<id>.toheplay.localhost:8443`. Two games never share an origin (§6.1);
- holding an entry HTML file, `game.json` (§3), its assets and its service worker, `sw.js` (§11);
- with every URL relative, so the folder works under any path;
- immutable once built: any change is a new `version`.

## 3. Manifest: `game.json`

One JSON object (G2). Unknown fields are refused, at every level.

| Field | Type | Rule |
| --- | --- | --- |
| `id` | string | Kebab-case: `^[a-z0-9]+(?:-[a-z0-9]+)*$`, at most 58 characters (`MAX_ID_LENGTH`), so `game-<id>`, the first label of the game's host (§2), is one DNS label of at most 63 (ADR-0010, decision 2) |
| `version` | string | Semantic Versioning 2.0.0, without a leading `v`, at most 64 characters `[A]` |
| `protocol` | integer | `1` |
| `entry` | string | A relative path to an `.html` file in the folder. No leading `/`, no scheme, no `.` or `..` segment, no query |
| `title` | object | `vi` and `en`, each a string of 1 to 80 characters `[A]` |
| `capabilities` | array | What the game uses, each at most once. Protocol 1 knows only `save` |
| `budgets` | object | Optional. `saveBytes`: an integer from 1 to 1 048 576 (1 MiB), default 65 536 (64 KiB); see §8 |
| `orientation` | string | Optional. `any` (the default), `portrait` or `landscape`: how the game wants the screen held (ADR-0013). The hub never locks the screen; held the other way, it covers the game with a line to turn it and pauses it |
| `screen` | string | Optional. `bar` (the default) or `whole`: how much of the screen the game holds while it runs (ADR-0018). With `whole` the hub's bar goes at `ready`, and what a game must then do itself is in §11 |
| `cover` | string | Optional. A relative path to an image in the folder, ending in `.png`, `.jpg`, `.jpeg`, `.webp`, `.avif` or `.svg`, with the same path rules as `entry`. At 16:9, 1600 × 900 px is enough: the hub's first screen shows it on a wide window (ADR-0013) |
| `poster` | string | Optional. The same rule as `cover`. An upright picture, about 4:5 and 1000 px wide, its subject in the middle, a little above the centre: the hub's first screen on a phone, and, cut to a square, the game's tile |
| `logo` | string | Optional. The same rule as `cover`. The game's name in its own lettering, white or light, on nothing, cut close: the hub lays it over the dark foot of the picture. Without it the hub writes the title |
| `hook` | object | Optional. `vi` and `en`, each a string of 1 to 60 characters: one line under the title, on the hub's first screen, for a game not played yet (ADR-0013) |
| `onDemand` | array | Optional. Files of the build that are fetched only when the game asks for them (ADR-0019): relative paths with the same rules as `entry`; in the file's own name `*` stands for any part of it, in a folder's name it is refused. A name that fits no file of the build, or fits the entry, a script or a style, fails the build step. What a game must then do is in §11 |

A manifest with the defaults left out:

```json manifest
{
  "id": "hello",
  "version": "1.0.0",
  "protocol": 1,
  "entry": "index.html",
  "title": { "vi": "Xin chào", "en": "Hello" },
  "capabilities": ["save"]
}
```

A manifest with a budget:

```json manifest
{
  "id": "quiet-garden",
  "version": "0.3.1-beta.2",
  "protocol": 1,
  "entry": "play/index.html",
  "title": { "vi": "Khu vườn yên tĩnh", "en": "Quiet garden" },
  "capabilities": ["save"],
  "budgets": { "saveBytes": 8192 }
}
```

A manifest with the shelf's fields and an orientation (ADR-0013):

```json manifest
{
  "id": "hello",
  "version": "0.2.0",
  "protocol": 1,
  "entry": "index.html",
  "title": { "vi": "Xin chào", "en": "Hello" },
  "hook": { "vi": "Chạm đủ số lần là xong.", "en": "Tap enough times and you are done." },
  "cover": "cover.svg",
  "orientation": "portrait",
  "capabilities": ["save"]
}
```

A manifest of a game that holds the whole screen (ADR-0018) and leaves its music to those who turn it on (ADR-0019), and
one without capabilities:

```json manifest
{
  "id": "quiet-valley",
  "version": "1.0.0",
  "protocol": 1,
  "entry": "index.html",
  "title": { "vi": "Thung lũng yên", "en": "Quiet valley" },
  "screen": "whole",
  "capabilities": ["save"],
  "onDemand": ["assets/day-*.mp3", "assets/night-*.mp3"]
}
```

```json manifest
{
  "id": "tap-tap",
  "version": "2.0.0",
  "protocol": 1,
  "entry": "index.html",
  "title": { "vi": "Chạm chạm", "en": "Tap tap" },
  "capabilities": []
}
```

The hub refuses a game whose manifest does not parse, and a call to a capability the manifest does not declare
([ADR-0002](../../decisions/0002-architecture-backbone.md), rule 3). The manifest stays strict, unlike the messages
(§4.1): it is checked when a game is built and registered, not by a receiver that may be older than the game.

## 4. Messages

### 4.1 Envelope

- Every message is one plain object, sent with `postMessage`, with the marker `tohe: true` and a string `type` (G3).
- **Two channels, one after the other** (Q-023, option 1; packet K5a, H5). `hello` and `init` go between the windows:
  the game posts `hello` to `window.parent`, and the hub posts `init` to the game's window with a `MessagePort`
  transferred. Every later message, both ways, goes over that port.
  The port travels in `event.ports`, not in the data, so the message schemas are the same on both channels (§6.2).
- **Senders are exact.** A sender sends exactly the fields listed below for each type, and only the listed error
  codes. `exactGameMessageSchema` and `exactHubMessageSchema` in `packages/contract` check this; the SDK's tests and
  the conformance kit (K10) use them.
- **Readers are tolerant.** A game ships with the SDK it was built with and is never rebuilt, and a phone may run a
  cached hub older than the game (v1 PRD §10.5). So a receiver:
  - drops fields it does not know, and reads the rest;
  - reads `saved.error` as any string; the SDK turns a code it does not know into `save-failed` (§7), and rejects a
    save that gets no answer within 10 s with `save-timeout` (§5), so `save()` always settles;
  - ignores a message whose `type` it does not know, or whose known fields do not parse.
- The one exception to "ignore" is a refused `save` (§4.4), so a game is never left waiting for its answer.

### 4.2 Game → hub

| `type` | Fields | When |
| --- | --- | --- |
| `hello` | `protocol` (`1`), `id`, `version` (as in the manifest) | First, then repeated until `init` arrives (§5) |
| `ready` | none | Once, in answer to `init`. From then on the game takes `saved`, `pause`, `resume`, `settings` and `back` |
| `save` | `requestId` (string, 1–64 characters, unique among the game's pending saves), `data` (§8) | After `ready`, whenever the game saves |
| `leave` | none | After `ready`, when the player leaves from inside the game. The hub stores the last save, ends the session and shows the shelf. Any game may send it (ADR-0018) |
| `sound` | `muted` (boolean) | After `ready`, when the player switches the sound inside the game. The hub keeps it, for every game, and answers with `settings` when that changed something. Any game may send it (ADR-0018) |
| `language` | `locale` (`vi` or `en`) | After `ready`, when the player chooses a language inside the game. The hub keeps it, for every game, and opens the game again with that `locale`, from the last save. The locale in use is ignored. Any game may send it (ADR-0023) |
| `invite` | none | After `ready`, when the player wants to invite a friend. The hub sends `pause`, shows its own sheet with a link to this game, and sends `resume` when it is closed. Any game may send it (ADR-0024) |
| `backed` | `requestId` (from the `back`), `stay` (boolean) | Once per `back`, within a second. `stay: true`: the game used it, to close something or to show its pause; `false`: the hub goes to the shelf |

```json game-to-hub
{ "tohe": true, "type": "hello", "protocol": 1, "id": "hello", "version": "1.0.0" }
```

```json game-to-hub
{ "tohe": true, "type": "ready" }
```

```json game-to-hub
{ "tohe": true, "type": "save", "requestId": "3", "data": { "target": 12, "taps": 4 } }
```

```json game-to-hub
{ "tohe": true, "type": "leave" }
```

```json game-to-hub
{ "tohe": true, "type": "sound", "muted": true }
```

```json game-to-hub
{ "tohe": true, "type": "language", "locale": "vi" }
```

```json game-to-hub
{ "tohe": true, "type": "invite" }
```

```json game-to-hub
{ "tohe": true, "type": "backed", "requestId": "1", "stay": true }
```

### 4.3 Hub → game

| `type` | Fields | When |
| --- | --- | --- |
| `init` | `protocol` (`1`), `seed` (integer 0 to 2³²−1), `save` (the last save of this game, or `null` for none; §8), `locale` (`vi` or `en`; `en` until the player chooses, ADR-0023), `muted` (boolean), `theme` (`light` or `dark`, the hub's theme now; ADR-0013), and to a game with `screen: "whole"` `insets` (below) | Once, in answer to the first valid `hello`, posted to the game's window with a `MessagePort` transferred (§6.2). An `init` that carries no port is ignored |
| `saved` | `requestId` (from the `save`), `ok`; when `ok` is `false`, `error` (§7) | Once per `save`, on the port |
| `pause` | none | After `ready`, whenever the hub needs the game to stop. The game stops until `resume` |
| `resume` | none | After a `pause`. The game may go on |
| `settings` | `theme` (`light` or `dark`), `muted` (boolean), both always present, and to a game with `screen: "whole"` `insets` | After `ready`, on the port, each time one of them changes; a change made between `init` and `ready` is sent right after `ready`. Never a repeat of what the game has. The game follows it at once (ADR-0013) |
| `back` | `requestId` (string, 1–64 characters) | After `ready`, on the port, when the player goes back (the phone's button or gesture, the browser's arrow). Only to a game with `screen: "whole"`; never a second one before the first is answered or its second has passed (ADR-0018) |

A reader takes an `init` without `theme`, as a hub older than ADR-0013 sends it; the SDK then uses the device's
`prefers-color-scheme`. A sender always sends it.

`insets` is `top`, `right`, `bottom` and `left`, each a number from 0 up: how many CSS pixels of the frame the notch and
the home bar take on that side. It is optional in both messages: a hub older than ADR-0018 sends none, nor does any hub
to a game that has the bar above it. The SDK then gives zeros.

```json hub-to-game
{ "tohe": true, "type": "init", "protocol": 1, "seed": 2654435769, "save": null, "locale": "vi", "muted": false, "theme": "light" }
```

```json hub-to-game
{ "tohe": true, "type": "init", "protocol": 1, "seed": 7, "save": { "target": 12, "taps": 4 }, "locale": "en", "muted": true, "theme": "dark" }
```

```json hub-to-game
{ "tohe": true, "type": "init", "protocol": 1, "seed": 7, "save": null, "locale": "vi", "muted": false, "theme": "light", "insets": { "top": 47, "right": 0, "bottom": 34, "left": 0 } }
```

```json hub-to-game
{ "tohe": true, "type": "saved", "requestId": "3", "ok": true }
```

```json hub-to-game
{ "tohe": true, "type": "saved", "requestId": "4", "ok": false, "error": "storage-failed" }
```

```json hub-to-game
{ "tohe": true, "type": "pause" }
```

```json hub-to-game
{ "tohe": true, "type": "resume" }
```

```json hub-to-game
{ "tohe": true, "type": "settings", "theme": "dark", "muted": true }
```

```json hub-to-game
{ "tohe": true, "type": "settings", "theme": "dark", "muted": true, "insets": { "top": 0, "right": 34, "bottom": 21, "left": 47 } }
```

```json hub-to-game
{ "tohe": true, "type": "back", "requestId": "1" }
```

### 4.4 Validation

- The game side (the SDK) reads every hub message with `hubMessageSchema`.
- The hub reads every game message with `createGameMessageSchema(saveBytes)`, with the game's own budget.
- Save data is checked on the raw input before it is parsed (§8), so neither deep nesting nor an own `__proto__` key
  can get past the budget. The hub stores the parsed value, never the raw input.
- A `save` the hub refuses is still answered when its `requestId` is readable: `saved` with `ok: false` and the
  error code of §7. Any other message that does not parse is ignored.

## 5. Sequence

```text
 hub                                            game (sandboxed iframe)
  │ load https://game-<id>.<players' host>/<version>/<entry>#hub=<hub origin>
  │ ───────────────────────────────────────────────►│
  │◄─────────────────────────────────────── hello    │  window; repeated until init (the SDK: every 250 ms [A])
  │ init (protocol, seed, save, locale, muted, theme)►│  window, with a MessagePort transferred
  │ ═══════════ from here on, only the port ═══════ │
  │◄─────────────────────────────────────── ready    │  the SDK sends it as connect() resolves
  │                  … play …                        │
  │◄─────────────────────────────────────── save     │  requestId, data
  │ saved (requestId, ok | error) ─────────────────►│
  │ pause ─────────────────────────────────────────►│  the game stops
  │ resume ────────────────────────────────────────►│
  │ settings (theme, muted, insets) ───────────────►│  when one changes
  │◄─────────────────────────────────────── sound    │  switched inside the game; settings follows
  │ back (requestId) ──────────────────────────────►│  only to a game with screen "whole"
  │◄────────────────────────────────────── backed    │  requestId, stay
  │◄─────────────────────────────────────── leave    │  the last save is stored, then the shelf
```

- **The handshake limit is 10 seconds** (v1 PRD §10.4), `HANDSHAKE_TIMEOUT_MS`:
  - the hub gives up when `ready` has not arrived 10 s after it started loading the game, and shows an error;
  - the SDK gives up when `init` has not arrived 10 s after `connect()`.
- The hub answers only the first valid `hello` and ignores the rest. `hello` must carry the `id` and `version` of the
  manifest the hub loaded; otherwise the hub ignores it.
- **After `init`, only the port** (§6.2). The hub ignores every later window message from the frame, and the SDK
  stops listening on its window. An `init` that carries no port is ignored: the SDK keeps sending `hello` and, without
  a port, times out.
- **`save()` always settles.** The SDK rejects a pending `save()` with `save-timeout` when no `saved` arrives within
  10 seconds of sending it, `SAVE_TIMEOUT_MS` `[A]` (chosen to match the handshake limit, not measured), and ignores a
  `saved` that arrives later for it. So a game is never left waiting when the hub is gone.
- **"Back" always gets the player out** (ADR-0018, decision 5). When no `backed` arrives within a second of `back`,
  `BACK_TIMEOUT_MS` `[A]`, the hub shows its bar over the game, and the next "back" leaves without asking. A `backed`
  that arrives later is still heard: the bar goes, or the hub leaves. While the hub itself speaks (opening, failed, held
  the wrong way) it does not ask: "back" leaves.
- **`leave` waits for the saves sent before it**, two seconds at most `[A]`, so storage that hangs holds nobody.
- Anything but `ready` before `ready`, and anything but `init` before `init`, is out of sequence; a receiver may ignore
  it.
- The game starts running after `ready`. A hub that needs the game paused before play, for example because the page is
  hidden, sends `pause` right after `ready`.
- The SDK posts `ready` just before `connect()` resolves. A hub message is a separate task, so it reaches the game
  only after the code that follows `await connect()` has run: a game that registers `onPause` and `onResume` there,
  before any other `await`, misses no `pause`.

## 6. Sandbox and origins

Each game has an origin of its own under the players' domain ([ADR-0008](../../decisions/0008-one-origin-per-game.md),
owner, 2026-12-13). The per-game origin replaced the opaque-origin sandbox of ADR-0002, under which a game could not
play offline: no service worker serves an opaque-origin frame (measured in Chromium 159 and WebKit 27.2, [the offline
game files note](../../research/2026-12-07-offline-game-files.md), §4). The messages did not change, so the protocol
stays 1 (§10). The hub, the SDK and the conformance kit moved to this section in packet
[K5a](../../plans/m0-walking-skeleton/packets/k5a-play-hub.md). Statements below that K10's suite proved under the
opaque origin say so, and are marked **Re-proof (K5a)**: the kit ran them again under the game's own origin, a listener
per game on `127.0.0.1` (`packages/game-kit/conformance/browser.spec.ts`), and each records the result.

**The origin's shape** is `https://game-<id>.<players' host>`, one level below the players' host
([ADR-0010](../../decisions/0010-first-level-game-hosts.md), owner, 2026-12-14; it replaced the two-level host of
ADR-0008, decision 1). The hub derives it from its own host (§2), and the games host
answers a host named `game-<id>.<anything>` with the game of that id, any other host with `404`. The players' host
frames only the known games: its CSP's `frame-src` lists each known game's origin, never a wildcard (ADR-0010,
decision 5).

### 6.1 The sandbox (G4, changed by ADR-0008)

- The hub's iframe has `sandbox="allow-scripts allow-same-origin"` and nothing else. It loads the game from the game's
  own origin (§2), and the games host sends the same sandbox in the game's CSP header, with `frame-ancestors` set to
  the players' origin (ADR-0008, decisions 2 and 5), so a file opened on its own gets it too.
- **`allow-same-origin` keeps the game's own origin, never the hub's.** The frame is cross-origin to the hub, so the
  game cannot read the hub's document, storage or cookies. Measured in the spike with a per-game origin over HTTP:
  reading `window.parent.location` or `window.parent.document` throws (the note, §4). **Re-proof (K5a)** with the kit's
  per-game origin, probe "the hub's document is out of reach of the game": reading `parent.location.href`,
  `parent.document` and `parent.localStorage` each threw `SecurityError` in Chromium 159 (Playwright 1.65.2, run locally
  on 2026-12-13). WebKit: the same, CI run 49099627164 on PR #21.
- **Both tokens are safe only on a frame from another origin.** On a same-origin frame, `allow-scripts` with
  `allow-same-origin` would let the document remove its own sandbox
  ([MDN, `<iframe>`](https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Elements/iframe), the `sandbox`
  attribute). So the hub never frames a game from its own origin, and two games never share a host (ADR-0008,
  decision 2).
- **What a game has on its own origin:** storage (`localStorage`, IndexedDB, Cache Storage) and a service worker,
  and it can write cookies: in the spike, `document.cookie` wrote one when the game and the hub were same-site, as they
  are in production (the note, §4). Its storage is partitioned as a cross-origin frame's; WebKit gives such a
  frame 10% of the main frame's origin quota (webkit.org, 2023-08-10, cited in the note, §2). The browser no longer
  enforces "persist only through `save()`" (v1 PRD §10.2): the conformance kit checks it (§11; ADR-0008, decision 7).
- **Cookies.** A game shares the players' registrable domain, so it could set a cookie for that domain that the API
  then receives. ADR-0008, decision 6, makes it harmless under four rules, each proven by a test: the platform sets
  only `__Host-` cookies; the API reads only `__Host-` cookies; a state-changing request needs the players' `Origin`
  ([identity spec](../identity.md)); and the kit fails a game that writes a cookie (§11).
- The sandbox still blocks pop-ups, top-level navigation and form submission, since their tokens are absent.
- **The sandbox does not stop a game from navigating its own frame.** The sandboxed navigation browsing context flag
  "prevents content from navigating browsing contexts other than the sandboxed browsing context itself"
  ([HTML spec](https://html.spec.whatwg.org/multipage/browsers.html#sandboxed-navigation-browsing-context-flag)). The
  new document is sandboxed too, and the iframe's `contentWindow` stays the same object. A new document on the game's
  origin has the game's origin again, so it passes both checks of §6.2; MDN warns that a receiver "must first check
  the identity of the sender"
  ([MDN, `postMessage`](https://developer.mozilla.org/en-US/docs/Web/API/Window/postMessage)), and neither check can
  tell two documents of one origin apart. A document on another origin fails the `event.origin` check.
  - Under the opaque origin, K10's probe "self-navigation and a transferred MessagePort"
    (`packages/game-kit/conformance/browser.spec.ts`) asserted that both documents had the origin `"null"` and that the
    new one passed the `event.source` check, in Chromium 159 and WebKit 27.2. **Re-proof (K5a):** the same probe with
    the game's own origin, expecting that origin for both documents. In Chromium 159 (Playwright 1.65.2, run locally on
    2026-12-13), both documents had the game's origin and the new one passed the `event.source` check. WebKit: the same,
    CI run 49099627164 on PR #21.

### 6.2 Origin checks (G5, changed by ADR-0008)

- **The hub** accepts a window message only when `event.source` is its own iframe's `contentWindow` **and**
  `event.origin` is the game's origin (ADR-0008, decision 4). Under the opaque origin `event.origin` was `"null"` and
  proved nothing, so `event.source` was the only check.
- **The hub must bind a session to one game document**, because a game that navigates its frame (§6.1) would otherwise
  reach the session that `init` opened. The hub transfers a `MessagePort` in `init`, and all later traffic goes over
  that port; a new document never holds it (owner, 2026-12-07,
  [Q-023](../../questions.md#q-023-how-the-hub-binds-a-game-session-to-one-document)). ADR-0008 leaves this unchanged.
  The SDK, the hub and the kit's fake hub moved to the port in K5a, inside protocol 1, before any game build shipped
  (§4.1, §5). The browser behaviour is checked by the conformance kit's probe "self-navigation and a transferred
  MessagePort" (`packages/game-kit/conformance/browser.spec.ts`), which asserts it in Chromium and WebKit: a port
  transferred to the game's document carries messages both ways across the sandbox, and after the frame navigates itself
  nothing arrives on the hub's end of the port and the hub's posts on it never reach the new document. What each browser
  did under the opaque origin is recorded in Q-023. **Re-proof (K5a)** under the game's own origin: in Chromium 159
  (Playwright 1.65.2, run locally on 2026-12-13), the first document sent `{"from": "first"}` on the port; after it
  navigated, nothing arrived on the hub's end, the new document received nothing on a port, and the hub's end got no
  `close` event. WebKit: the same, CI run 49099627164 on PR #21.
- **The hub posts to the game with the game's origin as the target origin**, `init` included (ADR-0008, decision 4).
  If the frame holds a document of another origin, the browser does not deliver the message. After `init`, traffic
  goes over the port, which has no target origin. Under the opaque origin the hub had to post with `"*"`, since an
  opaque origin cannot be named
  ([MDN, `postMessage`](https://developer.mozilla.org/en-US/docs/Web/API/Window/postMessage)). Either way, the hub
  sends a game nothing the game may not see: its seed, its own save, the locale and the mute setting.
- **The game** learns the hub's origin from its URL fragment, `#hub=<origin>` (the origin URL-encoded or not, e.g.
  `#hub=https%3A%2F%2Ftoheplay.localhost%3A8443`). It posts only to that origin, and accepts a message only when
  `event.source` is `window.parent` and `event.origin` is that origin. A forged fragment gains nothing: a game holds no
  secrets. K10's probe "#hub=" (`packages/game-kit/conformance/browser.spec.ts`) asserted both forms under the opaque
  origin; **Re-proof (K5a)** under the game's own origin: in Chromium 159 (Playwright 1.65.2, run locally on
  2026-12-13), `location.hash` held the fragment as the hub wrote it, encoded and raw, and the SDK read the hub's origin
  from both. WebKit: the same, CI run 49099627164 on PR #21.

### 6.3 CORS on the games host

With its own origin, a game's files are same-origin to its document. Under the opaque origin every fetch of a game was
cross-origin, which is why the games host sends `Access-Control-Allow-Origin: *`.

- **A game's own files need no CORS header** `[A]`. Module scripts always use the CORS protocol: "Unlike classic
  scripts, module scripts require the use of the CORS protocol for cross-origin fetching"
  ([MDN, `<script>`](https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Elements/script)); the HTML spec
  fetches them with mode `"cors"`
  ([fetch a single module script](https://html.spec.whatwg.org/multipage/webappapis.html#fetch-a-single-module-script)).
  A same-origin request passes that protocol without the header. Vite's `crossorigin` stylesheet and `fetch()` of the
  game's own files are same-origin too. **Re-proof (K5a):** see the CORS probe below; the game's module script ran
  without the header in Chromium 159 (Playwright 1.65.2, run locally on 2026-12-13).
  WebKit: the same, CI run 49099627164 on PR #21.
- **The games host keeps `Access-Control-Allow-Origin: *`** `[A]`. A game's files are public and immutable, and the
  games host serves them without credentials and sets no cookies (ADR-0002, rule 3), so `*` exposes nothing that is
  not public already: "For requests without credentials, the literal value `*` can be specified as a wildcard"
  ([MDN, `Access-Control-Allow-Origin`](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Access-Control-Allow-Origin)).
  Removing it would be a change to `packages/game-kit/src/headers.ts`, which the kit and the games host share.
- **`null` stays wrong.** "The `null` value for the `Access-Control-Allow-Origin` header should be avoided", since any
  origin can create a document with a `null` origin (same page).
- **`'self'` is the game's origin.** Under the opaque origin, WebKit refused a game's `fetch()` of its own `game.json`
  under `connect-src 'self'`, while Chromium allowed it (the note, §4). With a real origin `'self'` matches the game's
  files in every engine `[A]`. **Re-proof (K5a)**, probe "connect-src 'self': the game fetches its own files":
  `fetch('./data.json')` answered `200` with the file's body and no CSP violation in Chromium 159 (Playwright 1.65.2,
  run locally on 2026-12-13). WebKit: the same, CI run 49099627164 on PR #21.
- Evidence under the opaque origin, kept as the record: K10's probe "CORS: a module script runs with
  Access-Control-Allow-Origin: \*, and not without it" (`packages/game-kit/conformance/browser.spec.ts`) asserted that a
  sandboxed game's module script ran when its file was served with `*`, did not run when the header was missing, and
  that its request carried `Origin: null` ([MDN,
  `Origin`](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Origin)). Seen in Chromium 159 and
  WebKit 27.2 (Playwright 1.65.2; CI run 49073577905, 2026-12-13). **Re-proof (K5a):** under the game's own origin the
  module script is expected to run with and without the header; what the request's `Origin` header holds is recorded per
  browser. The probe is now "CORS: the game's own module script runs with Access-Control-Allow-Origin: \* and without
  it". In Chromium 159 (Playwright 1.65.2, run locally on 2026-12-13), the module ran both ways. The probe records the
  request's `Origin` header as an observation, not an assertion: Chromium sent the game's own origin. WebKit: the same,
  CI run 49099627164 on PR #21.

## 7. Error codes

| Code | Where | Meaning |
| --- | --- | --- |
| `invalid` | `saved.error`, SDK | The `save` did not parse: data not JSON, `null`, an own `__proto__` key, or nested deeper than 64 (§8). In the SDK, also a manifest passed to `connect()` that does not parse |
| `too-large` | `saved.error`, SDK | The data is over the game's `budgets.saveBytes`. The SDK refuses it before sending |
| `not-declared` | `saved.error`, SDK | The manifest does not declare `save`. The SDK refuses it before sending |
| `storage-failed` | `saved.error` | The hub could not store the save, e.g. the device's storage is full |
| `save-failed` | SDK | The hub answered with an error code this SDK does not know (§4.1) |
| `save-timeout` | SDK | No `saved` within 10 s of sending the `save` (`SAVE_TIMEOUT_MS`, §5). The hub never sends it |
| `handshake-timeout` | SDK | No `init` within 10 s of `connect()` |
| `no-hub` | SDK | The game's URL has no valid `#hub=<origin>`: it was not loaded by the hub |

The SDK rejects `session.save()` and `connect()` with a `GameSdkError` that carries one of these codes; `save()`
never throws. Adding a code keeps the protocol number (§10).

## 8. Budgets

- **Save data** is any JSON value except `null`, which `init` uses for "no save".
  - Its size is the UTF-8 byte length of `JSON.stringify(data)` (`saveSize()` in `packages/contract`).
  - It must not exceed `budgets.saveBytes`: 64 KiB by default, and a game may declare up to 1 MiB
    (`MAX_SAVE_BYTES`). Both numbers are v1's: "64 KB of JSON per game by default. A game may declare up to 1 MB"
    (v1 PRD §5.6).
  - It nests at most 64 arrays and objects deep (`MAX_SAVE_DEPTH`) `[A]`: chosen, not measured. Without a limit, a
    deep enough value overflows the stack of the parser.
  - It has no own `__proto__` key: JSON parsing drops one, so the stored value would differ from what was measured.
  - `inspectSaveData()` checks all of this on the raw input, without recursion, before the JSON parse, and stops as
    soon as the count passes the budget. The SDK runs it before sending; the hub runs it through the schema.
- **Scope of a save.** `init.save` is the last save of this game `id` for the player's profile, whatever `version`
  wrote it: a new version gets the old save (§11).
- The `saves` module (K11) enforces the same cap and limits on the server ([save sync](save-sync.md)).
- Protocol 1 has no size budget for the build itself; v1 had one (v1 PRD §10.1), and it comes back with the kit.

## 9. Seed and determinism (G7)

- The hub draws a seed per session, a 32-bit unsigned integer, and sends it in `init`.
- A game takes all its randomness from that seed (v1 PRD §10.2), through `packages/rules`:
  - `Rules<State, Move>`: `init(seed) → State` and `apply(state, move) → State`, both pure;
  - a seeded PRNG of our own (Mulberry32), whose state is a number kept in the game's `State`, so `apply` stays pure.
- A game's `rules/` imports nothing with I/O, DOM, time or randomness
  ([ADR-0002](../../decisions/0002-architecture-backbone.md), rule 4). The same code runs in the browser and in a Node
  worker.
- **What is tested:** `packages/rules` checks that Node's main thread and a Node `worker_threads` Worker give the same
  state, and pins Mulberry32's output for fixed seeds (`packages/rules/src/vectors.ts`). The conformance kit's test
  "the pinned Mulberry32 vectors match" (`packages/game-kit/conformance/browser.spec.ts`) runs the built
  `packages/rules` in Chromium and WebKit and asserts the same values; it passed in Chromium 159 and WebKit 27.2 (CI
  run 49073577905, 2026-12-13).
- **Determinism hazards** that rules must avoid, since engines may differ on them:
  - `Math.sin`, `Math.exp` and the other functions the spec calls "implementation-approximated", and the `**`
    operator ([ECMA-262 §21.3.2](https://tc39.es/ecma262/#sec-function-properties-of-the-math-object));
  - `Intl` and `toLocale*`, which depend on the engine's locale data;
  - `Array.prototype.sort` with a comparator that is not consistent, whose order the spec leaves to the engine.

## 10. Versioning (G6)

- `protocol` is an integer, in the manifest and in `hello` and `init`.
- Adding something optional keeps the number: an optional field, a new error code, or a new message type a receiver
  may ignore. Tolerant readers (§4.1) make this safe both ways: the old SDK inside a deployed game and an old hub
  cached on a phone both drop what they do not know.
- A breaking change takes a new number, and the hub supports N and N−1 until every game has moved (v1 PRD §10.5).
  Examples: a new required field, a changed meaning, a removed message.
- The exact schemas change with each addition, so new senders are checked against the new shape.
- The manifest is strict (§3): a manifest field is added to the schema before any game uses it.
- A change to this contract is a T3 change: the schemas, this page and conformance change together.
- Protocol 1 has no predecessor, so the hub supports only 1.
- ADR-0008 changed the sandbox and the origin checks (§6) inside protocol 1, as Q-023's port did: the messages and
  their schemas did not change, and no game build had shipped.
- ADR-0013 added, inside protocol 1, `init.theme` (optional to readers), the message `settings`, and the optional
  manifest fields `orientation`, `cover` and `hook`.
- Packet `hub-stage` added, inside protocol 1, the optional manifest fields `poster` and `logo` (owner, 2026-12-28:
  [Q-031](../../questions.md#q-031-which-look-does-the-hub-take)).
- ADR-0018 added, inside protocol 1, the optional manifest field `screen`, the messages `leave`, `sound`, `backed` and
  `back`, and the optional `insets` of `init` and `settings`. An older hub ignores the first three and has its bar; it
  never sends `back`, and an older game is never asked, since it has no `screen`.
- ADR-0019 added, inside protocol 1, the optional manifest field `onDemand`. The hub does nothing with it.
- ADR-0023 added, inside protocol 1, the message `language`. An older hub ignores it, so the game stays as it is.
- ADR-0024 added, inside protocol 1, the message `invite`. An older hub ignores it.

## 11. A game must and must not (protocol 1)

From v1 PRD §10.2, only what protocol 1 covers. Contrast, layout and the shell come back with their features.

**A game must:**

- wait for `init` before it starts;
- persist its state only through `save()`: no `localStorage`, `sessionStorage`, IndexedDB or origin private file
  system (`navigator.storage.getDirectory()`,
  [Q-025](../../questions.md#q-025-is-the-origin-private-file-system-storage-a-game-may-use)), and nothing in Cache
  Storage but its own files (see "may" below). The browser does not enforce this, since a game has storage on its
  own origin (§6.1); the conformance kit checks it (ADR-0008, decision 7). Games are first-party
  ([Q-010](../../questions.md#q-010-will-third-parties-build-games)), so the rule also rests on review;
- take all its randomness from the `seed`;
- stop on `pause`, and go on only on `resume`;
- respect `muted`, and follow it when `settings` changes it;
- have every word in both languages, take the one of `init.locale`, and offer the other (`session.setLocale()`) where its
  settings are (ADR-0023);
- follow the theme: start in `init.theme` (the SDK's `session.theme`) and follow each `settings`, without a restart
  (ADR-0013). `settings` may come at any time after `ready`, paused or not; a game that subscribes with
  `onSettings` after another `await` reads `session.theme` and `session.muted` first, since a change sent right after
  `ready` may have passed;
- keep working, without errors, when the hub covers it for orientation: it gets `pause` and then `resume`;
- with `screen: "whole"` (ADR-0018), be complete without the hub's bar: offer a way to leave (`session.leave()`) and a
  sound switch (`session.setMuted()`), keep its buttons out of `session.insets`, start when there are none,
  answer `back` within a second, also while paused, and let go after at most three "backs" in a row
  (`session.onBack()`). The conformance kit checks the last three;
- keep each save within its budget;
- accept or discard a save written by an earlier version of itself: `init.save` is not tied to a version (§8);
- play offline after one online load: once the hub has framed it online, it starts, finishes the handshake and saves
  with the device offline, its files served by its own service worker (v1 PRD §5.5; owner, 2026-12-13: "Bắt buộc",
  packet [K5c](../../plans/m0-walking-skeleton/packets/k5c-offline.md), O7). So a game ships a service worker on its
  own origin, scoped to its folder, that keeps its built files in Cache Storage and answers for them; the worker the
  SDK provides does it (below). The conformance kit checks it, and needs every file of the game's folder to be
  answered by the worker offline: the HTTP cache alone does not count. Chromium serves a game from it offline,
  WebKit did not in the same session (the offline note, §4 row 1o), and a pass must hold in both;
- with `onDemand` (ADR-0019), ask for none of those files before `ready`, and start, play and save without them, online
  and offline: what it cannot show or play then, it leaves out. A worker of the game's own fetches none of them by
  itself. The conformance kit checks that none is asked for too early, that the worker fetches none, and that the game
  starts, saves and is kept for offline when they are not there.

**A game must not:**

- write a cookie, by `document.cookie`, the Cookie Store API or any other way. The conformance kit fails a game that
  does (ADR-0008, decision 6);
- make a network request outside its own folder, `/<version>/` on its own origin: no CDNs, fonts, analytics or ads;
- use `eval` or inline scripts (the production CSP enforces it);
- open pop-ups, navigate the top window or submit forms (the sandbox blocks them);
- navigate its own frame (the sandbox allows it; §6.1);
- assume the hub's origin: it reads it from the fragment (§6.2);
- call the platform API. The hub calls it on the game's behalf.

**A game may** (owner, 2026-12-07, decision C5 of
[packet K10](../../plans/m0-walking-skeleton/packets/k10-conformance.md#decisions)):

- compile and run WebAssembly (`'wasm-unsafe-eval'` in `script-src`; it allows no JS `eval`);
- use inline styles (`'unsafe-inline'` in `style-src`; no script runs from it, and images, fonts and requests stay
  limited to `'self'`, so a style cannot send data out);
- start workers (`worker-src 'self' blob:`). Under the opaque origin only `blob:` workers ran:
  `new Worker('./worker.js')` threw `SecurityError`, while a worker from a `blob:` URL the game created ran
  (Chromium 159, a one-off check on 2026-12-13, not part of the suite). With its own origin, a worker from the game's
  folder is same-origin and allowed by `worker-src 'self'` `[A]`. **Re-proof (K5a)**, probe "worker-src 'self': a
  worker from the game's folder runs": `new Worker('./worker-script.js')` ran and answered, with no CSP violation, in
  Chromium 159 (Playwright 1.65.2, run locally on 2026-12-13). WebKit: the same, CI run 49099627164 on PR #21;
- replace the SDK's worker with its own, within its folder (`connect({ worker })`), as long as it still plays
  offline after one online load (the "must" above; ADR-0008, decision 3).

**The worker the SDK provides** (packet K5c, O4–O6 and O8):

- **The build step.** `tohe-game-sw <dist>`, a command of `@toheplay/game-sdk`, runs after the game's own build and
  writes `sw.js` at the top of the game's folder, `/<version>/sw.js`, wherever the entry is: the default worker, the
  list of the files it stores, and the name of its cache, `tohe-game:<version>:<build hash>` (the hash covers every
  listed file's path and content). It stores every file of the build but itself, source maps (`*.map`) and anything
  under a name that starts with a dot `[A]`; those the manifest names in `onDemand` stand in a list of their own, and
  the hash covers them too. It refuses to overwrite an `sw.js` it did not write. `games/hello` runs it in its `build`
  script.
- **Registration.** `connect()` registers `/<version>/sw.js` with the scope `/<version>/` once `init` has arrived and
  `ready` is sent, and only when the page is online and the browser offers service workers. It finds the folder from
  the document's URL and the manifest's `entry`, so an entry in a subfolder (`play/index.html`) registers the same
  worker. A failure is a console warning, never an error or a rejection: the game plays on, online.
  `connect({ worker })` names another worker, a path relative to the folder; `worker: false` registers none, and the
  game then fails the offline check unless its own worker does the same. A failure is not reported to the hub:
  protocol 1 has no message for it `[A]`.
- **What it does.** Its scope is the game's folder, `/<version>/`. On install it stores every listed file, and the
  install fails when one cannot be fetched. It asks for the entry past the browser's HTTP cache, which keeps a game's
  files for a year: otherwise a new build under an old version would keep the old entry, and with it a script that is
  gone. It answers a `GET` of a listed file from its cache, and from the network when the entry is gone. Every other
  request goes to the network untouched, so the rule on requests above still holds. On activate it deletes the caches of
  its own version that another build of that version left. Caches of older versions stay until the browser evicts them
  `[A]`: one worker cannot know which versions of the game the hub still frames, and how long the games host keeps an
  older version's folder is not decided yet, so a clean-up across versions is open.
- **Files on demand** (ADR-0019) are not stored on install. The first time the game asks for one, it comes from the
  network and is kept if it came whole (status 200); from then on it is there offline too. An error is passed on and not
  kept, nor is a part of a file (206): a media element may ask for parts, so a game takes such a file with `fetch()`. A
  file kept for one build goes with that build's cache. A page still open on an older build, after the host has a newer
  one, may get a 404 for a file it had not asked for yet, and does without it. Only in a game with such files the worker
  takes over the open page as soon as it is active, or it would hear nothing of what is asked for during the first
  visit. What was asked for before that is kept the next time it is fetched online.
- **Headers.** The games host serves `sw.js` with the headers of every other file, except `Cache-Control: no-cache`,
  so the browser checks it for an update; it sends no `Service-Worker-Allowed`, since the scope is the worker's own
  folder (O8). The CSP header, `sandbox` included, comes with it too: the worker registered, installed and served the
  game offline under it in Chromium 159 and WebKit 27.2 (Playwright 1.65.2, `pnpm conformance` run locally on
  2026-12-13).
- **What it costs.** It stores the whole build, but for the files on demand nobody asked for, in the game origin's
  storage, which WebKit caps for a cross-origin frame at 10% of the main frame's origin quota (§6.1). For `games/hello`
  that is 4 files, about 40 KB.

The production headers of a game's files, this CSP included and the worker's `no-cache`, have one source:
`packages/game-kit/src/headers.ts`.
The conformance kit serves game files with it, and the games host (K9) reuses it. Its CSP carries
`sandbox allow-scripts allow-same-origin` (ADR-0008, decision 5; §6.1).

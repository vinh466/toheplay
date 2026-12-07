---
id: ARCH-game-contract
title: Game Contract, protocol 1
status: proposed
date: 2026-12-07
sources:
  - docs/plans/m0-walking-skeleton/packets/k4-game-contract.md
  - docs/decisions/0002-architecture-backbone.md
  - docs/decisions/0006-stack-baseline.md
  - archive/v1/tohe-PRD.md
  - https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Elements/script (read 2026-12-07)
  - https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Attributes/crossorigin (read 2026-12-07)
  - https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Elements/iframe (read 2026-12-07)
  - https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Origin (read 2026-12-07)
  - https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Access-Control-Allow-Origin (read 2026-12-07)
  - https://developer.mozilla.org/en-US/docs/Web/API/Window/postMessage (read 2026-12-07)
  - https://html.spec.whatwg.org/multipage/webappapis.html#fetch-a-single-module-script (read 2026-12-07)
---

# Game Contract, protocol 1

The only interface between a game and the platform ([ADR-0002](../../decisions/0002-architecture-backbone.md), rules 2
and 3). This page is the spec of protocol 1; the schemas in `packages/contract` implement it, and the examples below
are tested against them (`packages/contract/test/schemas.test.ts`). It describes what is, not progress: status lives in
[the M0 plan](../../plans/m0-walking-skeleton/plan.md).

## 1. Scope

- **Protocol 1 is the minimum of the walking skeleton:** a manifest, a handshake, `save()`, and pause and resume, over
  `postMessage`. The decisions G1–G7 behind it were accepted by the owner on 2026-12-07
  ([packet K4](../../plans/m0-walking-skeleton/packets/k4-game-contract.md#decisions-for-the-owner)).
- **The source is v1, cut down.** The v1 contract also carried scores, rooms, entries, themes, orientation, identity
  levels and asset packs (v1 PRD §10.1). Each comes back with its feature, as an additive change (§10).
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

- served at `games.<host>/<id>/<version>/`;
- holding an entry HTML file, `game.json` (§3) and its assets;
- with every URL relative, so the folder works under any path;
- immutable once built: any change is a new `version`.

## 3. Manifest: `game.json`

One JSON object (G2). Unknown fields are refused, at every level.

| Field | Type | Rule |
| --- | --- | --- |
| `id` | string | Kebab-case: `^[a-z0-9]+(?:-[a-z0-9]+)*$`. The folder name on the games host |
| `version` | string | Semantic Versioning 2.0.0, without a leading `v` |
| `protocol` | integer | `1` |
| `entry` | string | A relative path to an `.html` file in the folder. No leading `/`, no scheme, no `.` or `..` segment, no query |
| `title` | object | `vi` and `en`, each a non-empty string |
| `capabilities` | array | What the game uses, each at most once. Protocol 1 knows only `save` |
| `budgets` | object | Optional. `saveBytes`: a positive integer, default 65536 (64 KiB) `[A]` |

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

A manifest with a budget, and one without capabilities:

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
([ADR-0002](../../decisions/0002-architecture-backbone.md), rule 3).

## 4. Messages

### 4.1 Envelope

- Every message is one plain object, sent with `postMessage`, with the marker `tohe: true` and a string `type` (G3).
- Each type has exactly the fields listed below; a message with an unknown type or an unknown field does not parse.
- **A receiver ignores anything that does not parse.** The one exception is a refused `save` (§4.4), so a game is
  never left waiting for its answer.

### 4.2 Game → hub

| `type` | Fields | When |
| --- | --- | --- |
| `hello` | `protocol` (`1`), `id`, `version` (as in the manifest) | First, then repeated until `init` arrives (§5) |
| `ready` | none | Once, in answer to `init`. From then on the game takes `saved`, `pause` and `resume` |
| `save` | `requestId` (string, 1–64 characters, unique among the game's pending saves), `data` (§8) | After `ready`, whenever the game saves |

```json game-to-hub
{ "tohe": true, "type": "hello", "protocol": 1, "id": "hello", "version": "1.0.0" }
```

```json game-to-hub
{ "tohe": true, "type": "ready" }
```

```json game-to-hub
{ "tohe": true, "type": "save", "requestId": "3", "data": { "target": 12, "taps": 4 } }
```

### 4.3 Hub → game

| `type` | Fields | When |
| --- | --- | --- |
| `init` | `protocol` (`1`), `seed` (integer 0 to 2³²−1), `save` (the last save, or `null` for none), `locale` (`vi` or `en`), `muted` (boolean) | Once, in answer to the first valid `hello` |
| `saved` | `requestId` (from the `save`), `ok`; when `ok` is `false`, `error` (§7) | Once per `save` |
| `pause` | none | After `ready`, whenever the hub needs the game to stop. The game stops until `resume` |
| `resume` | none | After a `pause`. The game may go on |

```json hub-to-game
{ "tohe": true, "type": "init", "protocol": 1, "seed": 2654435769, "save": null, "locale": "vi", "muted": false }
```

```json hub-to-game
{ "tohe": true, "type": "init", "protocol": 1, "seed": 7, "save": { "target": 12, "taps": 4 }, "locale": "en", "muted": true }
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

### 4.4 Validation

- The game side (the SDK) validates every hub message against `hubMessageSchema`.
- The hub validates every game message against `createGameMessageSchema(saveBytes)`, with the game's own budget.
- A `save` the hub refuses is still answered when its `requestId` is readable: `saved` with `ok: false` and the
  error code of §7. Any other message that does not parse is ignored.

## 5. Sequence

```text
 hub                                            game (sandboxed iframe)
  │ load games.<host>/<id>/<version>/<entry>#hub=<hub origin>
  │ ───────────────────────────────────────────────►│
  │◄─────────────────────────────────────── hello    │  repeated until init (the SDK: every 250 ms [A])
  │ init (protocol, seed, save, locale, muted) ────►│
  │◄─────────────────────────────────────── ready    │  the SDK sends it as connect() resolves
  │                  … play …                        │
  │◄─────────────────────────────────────── save     │  requestId, data
  │ saved (requestId, ok | error) ─────────────────►│
  │ pause ─────────────────────────────────────────►│  the game stops
  │ resume ────────────────────────────────────────►│
```

- **The handshake limit is 10 seconds** (v1 PRD §10.4), `HANDSHAKE_TIMEOUT_MS`:
  - the hub gives up when `ready` has not arrived 10 s after it started loading the game, and shows an error;
  - the SDK gives up when `init` has not arrived 10 s after `connect()`.
- The hub answers only the first valid `hello` and ignores the rest. `hello` must carry the `id` and `version` of the
  manifest the hub loaded; otherwise the hub ignores it.
- `save` before `ready`, and `saved`, `pause` or `resume` before `init`, are out of sequence; a receiver may ignore
  them.
- The SDK posts `ready` just before `connect()` resolves. A hub message is a separate task, so it reaches the game
  only after the code that follows `await connect()` has run: a game that registers `onPause` and `onResume` there,
  before any other `await`, misses no `pause`.

## 6. Sandbox and origins

### 6.1 The sandbox (G4)

- The hub's iframe has `sandbox="allow-scripts"` and nothing else.
- Without `allow-same-origin`, the game's document gets an opaque origin, "a special origin that always fails the
  same-origin policy (potentially preventing access to data storage/cookies and some JavaScript APIs)"
  ([MDN, `<iframe>`](https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Elements/iframe)). So the game cannot
  read storage or cookies or reach the hub's origin, and "persist only through `save()`" (v1 PRD §10.2) is enforced by
  the browser.
- The sandbox also blocks pop-ups, top-level navigation and form submission, since their tokens are absent.

### 6.2 Origin checks (G5)

- **The hub** accepts a message only when `event.source` is its own iframe's `contentWindow`; `event.origin` is
  `"null"` for a sandboxed game and proves nothing.
- **The hub posts to the game with target origin `"*"`.** An opaque origin cannot be named, as with `data:` URLs:
  "Because `data:` URLs have opaque origins, in order to send messages to a context with a `data:` URL, you must
  specify `"*"`" ([MDN, `postMessage`](https://developer.mozilla.org/en-US/docs/Web/API/Window/postMessage)). So the
  hub sends nothing to a game that the game may not see: its seed, its own save, the locale and the mute setting.
- **The game** learns the hub's origin from its URL fragment, `#hub=<origin>` (the origin URL-encoded or not, e.g.
  `#hub=https%3A%2F%2Ftoheplay.localhost%3A8443`). It posts only to that origin, and accepts a message only when
  `event.source` is `window.parent` and `event.origin` is that origin. A forged fragment gains nothing: a game holds no
  secrets.

### 6.3 CORS on the games host

The assumption of the packet is confirmed: **the games host must send `Access-Control-Allow-Origin: *`** on the files
of a game.

- **Module scripts always use CORS.** "Unlike classic scripts, module scripts require the use of the CORS protocol for
  cross-origin fetching" ([MDN, `<script>`](https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Elements/script)).
  The HTML spec fetches a module script with mode `"cors"`
  ([fetch a single module script](https://html.spec.whatwg.org/multipage/webappapis.html#fetch-a-single-module-script)).
  Without a `crossorigin` attribute, credentials are `same-origin`: "module scripts … always use CORS so only
  `crossorigin="use-credentials"` has an effect"
  ([MDN, `crossorigin`](https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Attributes/crossorigin)).
- **Every fetch of a sandboxed game is cross-origin.** The document's origin is opaque, so even its own folder on the
  games host is another origin, and its requests carry `Origin: null`
  ([MDN, `Origin`](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Origin)). Vite also marks the
  built stylesheet `crossorigin`, and `fetch()` of the game's own assets is CORS too.
- **`*` is right, `null` is wrong.** "For requests without credentials, the literal value `*` can be specified as a
  wildcard", and "the `null` value for the `Access-Control-Allow-Origin` header should be avoided", since any origin
  can create a document with a `null` origin
  ([MDN, `Access-Control-Allow-Origin`](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Access-Control-Allow-Origin)).
  The games host carries no cookies or session, so `*` exposes nothing that is not public already.
- K9 (the games host) and K10 (conformance) apply it ([the M0 plan](../../plans/m0-walking-skeleton/plan.md)). Not
  yet checked in a browser `[U]`: K10's kit runs the build on its own origin and will prove it.

## 7. Error codes

| Code | Where | Meaning |
| --- | --- | --- |
| `invalid` | `saved.error`, SDK | The `save` did not parse: data not JSON, `null`, or an unknown field. In the SDK, also a manifest passed to `connect()` that does not parse |
| `too-large` | `saved.error`, SDK | The data is over the game's `budgets.saveBytes`. The SDK refuses it before sending |
| `not-declared` | `saved.error`, SDK | The manifest does not declare `save`. The SDK refuses it before sending |
| `storage-failed` | `saved.error` | The hub could not store the save, e.g. the device's storage is full |
| `handshake-timeout` | SDK | No `init` within 10 s of `connect()` |
| `no-hub` | SDK | The game's URL has no valid `#hub=<origin>`: it was not loaded by the hub |

The SDK rejects `session.save()` and `connect()` with a `GameSdkError` that carries one of these codes.

## 8. Budgets

- **Save:** `data` is any JSON value except `null`, which `init` uses for "no save". Its size is the UTF-8 byte length
  of `JSON.stringify(data)` (`saveSize()` in `packages/contract`). It must not exceed `budgets.saveBytes`, 64 KiB by
  default `[A]`: the number was proposed in the packet and has not been measured against a game yet.
- Protocol 1 has no size budget for the build itself; v1 had one (v1 PRD §10.1), and it comes back with the kit.

## 9. Seed and determinism (G7)

- The hub draws a seed per session, a 32-bit unsigned integer, and sends it in `init`.
- A game takes all its randomness from that seed (v1 PRD §10.2), through `packages/rules`:
  - `Rules<State, Move>`: `init(seed) → State` and `apply(state, move) → State`, both pure;
  - a seeded PRNG of our own (Mulberry32), whose state is a number kept in the game's `State`, so `apply` stays pure.
- A game's `rules/` imports nothing with I/O, DOM, time or randomness
  ([ADR-0002](../../decisions/0002-architecture-backbone.md), rule 4). The same code runs in the browser and in a Node
  worker; `packages/rules` tests that both give the same state.

## 10. Versioning (G6)

- `protocol` is an integer, in the manifest and in `hello` and `init`.
- Adding something optional keeps the number. A breaking change takes a new number, and the hub supports N and N−1
  until every game has moved (v1 PRD §10.5).
- Because unknown fields are refused, an addition ships in the order of
  [ADR-0002](../../decisions/0002-architecture-backbone.md), rule 2: the receiver learns the new field first, then the
  sender starts sending it.
- A change to this contract is a T3 change: the schemas, this page and conformance change together.
- Protocol 1 has no predecessor, so the hub supports only 1.

## 11. A game must and must not (protocol 1)

From v1 PRD §10.2, only what protocol 1 covers. Theme, contrast, layout and the shell come back with their features.

**A game must:**

- wait for `init` before it starts;
- persist only through `save()`: no `localStorage`, IndexedDB or cookies (the sandbox blocks them anyway);
- take all its randomness from the `seed`;
- stop on `pause`, and go on only on `resume`;
- respect `muted`;
- keep each save within its budget.

**A game must not:**

- make a network request outside its own folder: no CDNs, fonts, analytics or ads;
- use `eval` or inline scripts (the production CSP of K10 enforces it);
- open pop-ups, navigate the top window or submit forms (the sandbox blocks them);
- assume the hub's origin: it reads it from the fragment (§6.2);
- call the platform API. The hub calls it on the game's behalf.

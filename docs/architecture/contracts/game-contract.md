---
id: ARCH-game-contract
title: Game Contract, protocol 1
status: accepted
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
  ([packet K4](../../plans/m0-walking-skeleton/packets/k4-game-contract.md#decisions-for-the-owner)).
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

- served at `games.<host>/<id>/<version>/`;
- holding an entry HTML file, `game.json` (§3) and its assets;
- with every URL relative, so the folder works under any path;
- immutable once built: any change is a new `version`.

## 3. Manifest: `game.json`

One JSON object (G2). Unknown fields are refused, at every level.

| Field | Type | Rule |
| --- | --- | --- |
| `id` | string | Kebab-case: `^[a-z0-9]+(?:-[a-z0-9]+)*$`, at most 64 characters `[A]`. The folder name on the games host |
| `version` | string | Semantic Versioning 2.0.0, without a leading `v`, at most 64 characters `[A]` |
| `protocol` | integer | `1` |
| `entry` | string | A relative path to an `.html` file in the folder. No leading `/`, no scheme, no `.` or `..` segment, no query |
| `title` | object | `vi` and `en`, each a string of 1 to 80 characters `[A]` |
| `capabilities` | array | What the game uses, each at most once. Protocol 1 knows only `save` |
| `budgets` | object | Optional. `saveBytes`: an integer from 1 to 1 048 576 (1 MiB), default 65 536 (64 KiB); see §8 |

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
([ADR-0002](../../decisions/0002-architecture-backbone.md), rule 3). The manifest stays strict, unlike the messages
(§4.1): it is checked when a game is built and registered, not by a receiver that may be older than the game.

## 4. Messages

### 4.1 Envelope

- Every message is one plain object, sent with `postMessage`, with the marker `tohe: true` and a string `type` (G3).
- **Senders are exact.** A sender sends exactly the fields listed below for each type, and only the listed error
  codes. `exactGameMessageSchema` and `exactHubMessageSchema` in `packages/contract` check this; the SDK's tests and
  the conformance kit (K10) use them.
- **Readers are tolerant.** A game ships with the SDK it was built with and is never rebuilt, and a phone may run a
  cached hub older than the game (v1 PRD §10.5). So a receiver:
  - drops fields it does not know, and reads the rest;
  - reads `saved.error` as any string; the SDK turns a code it does not know into `save-failed` (§7), so `save()`
    always settles;
  - ignores a message whose `type` it does not know, or whose known fields do not parse.
- The one exception to "ignore" is a refused `save` (§4.4), so a game is never left waiting for its answer.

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
| `init` | `protocol` (`1`), `seed` (integer 0 to 2³²−1), `save` (the last save of this game, or `null` for none; §8), `locale` (`vi` or `en`), `muted` (boolean) | Once, in answer to the first valid `hello` |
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

- The game side (the SDK) reads every hub message with `hubMessageSchema`.
- The hub reads every game message with `createGameMessageSchema(saveBytes)`, with the game's own budget.
- Save data is checked on the raw input before it is parsed (§8), so neither deep nesting nor an own `__proto__` key
  can get past the budget. The hub stores the parsed value, never the raw input.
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
- The game starts running after `ready`. A hub that needs the game paused before play, for example because the page is
  hidden, sends `pause` right after `ready`.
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
- **The sandbox does not stop a game from navigating its own frame.** The sandboxed navigation browsing context flag
  "prevents content from navigating browsing contexts other than the sandboxed browsing context itself"
  ([HTML spec](https://html.spec.whatwg.org/multipage/browsers.html#sandboxed-navigation-browsing-context-flag)). The
  new document is sandboxed too, so its origin is `"null"` again, and the iframe's `contentWindow` stays the same
  object: it passes the `event.source` check of §6.2. MDN warns that a receiver "must first check the identity of the
  sender", and `event.source` alone cannot tell the two documents apart
  ([MDN, `postMessage`](https://developer.mozilla.org/en-US/docs/Web/API/Window/postMessage)).

### 6.2 Origin checks (G5)

- **The hub** accepts a message only when `event.source` is its own iframe's `contentWindow`; `event.origin` is
  `"null"` for a sandboxed game and proves nothing.
- **The hub must bind a session to one game document**, because a game that navigates its frame (§6.1) would
  otherwise reach the session that `init` opened. The hub transfers a `MessagePort` in `init`, and all later traffic
  goes over that port; a new document never holds it (owner, 2026-12-07,
  [Q-023](../../questions.md#q-023-how-the-hub-binds-a-game-session-to-one-document)). The SDK and the hub move to the
  port in K5, inside protocol 1, before any game build ships. The browser behaviour is checked by the conformance
  kit's probe "self-navigation and a transferred MessagePort" (`packages/game-kit/conformance/browser.spec.ts`), which
  asserts it in Chromium and WebKit: a port transferred to the game's document carries messages both ways across the
  sandbox, and after the frame navigates itself nothing arrives on the hub's end of the port and the hub's posts on it
  never reach the new document. What each browser did is recorded in Q-023.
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
- K9 (the games host) and K10 (conformance) apply it ([the M0 plan](../../plans/m0-walking-skeleton/plan.md)). The
  conformance kit's probe "CORS: a module script runs with Access-Control-Allow-Origin: \*, and not without it"
  (`packages/game-kit/conformance/browser.spec.ts`) asserts it in Chromium and WebKit: a sandboxed game's module script
  runs when its file is served with `*` and does not run when the header is missing, and its request carries
  `Origin: null`. Seen in Chromium 159 and WebKit 27.2 (Playwright 1.65.2; CI run 49073577905, 2026-12-13).

## 7. Error codes

| Code | Where | Meaning |
| --- | --- | --- |
| `invalid` | `saved.error`, SDK | The `save` did not parse: data not JSON, `null`, an own `__proto__` key, or nested deeper than 64 (§8). In the SDK, also a manifest passed to `connect()` that does not parse |
| `too-large` | `saved.error`, SDK | The data is over the game's `budgets.saveBytes`. The SDK refuses it before sending |
| `not-declared` | `saved.error`, SDK | The manifest does not declare `save`. The SDK refuses it before sending |
| `storage-failed` | `saved.error` | The hub could not store the save, e.g. the device's storage is full |
| `save-failed` | SDK | The hub answered with an error code this SDK does not know (§4.1) |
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

## 11. A game must and must not (protocol 1)

From v1 PRD §10.2, only what protocol 1 covers. Theme, contrast, layout and the shell come back with their features.

**A game must:**

- wait for `init` before it starts;
- persist only through `save()`: no `localStorage`, IndexedDB or cookies (the sandbox blocks them anyway);
- take all its randomness from the `seed`;
- stop on `pause`, and go on only on `resume`;
- respect `muted`;
- keep each save within its budget;
- accept or discard a save written by an earlier version of itself: `init.save` is not tied to a version (§8).

**A game must not:**

- make a network request outside its own folder: no CDNs, fonts, analytics or ads;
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
- start workers (`worker-src 'self' blob:`). In practice only from `blob:` URLs: the game's document has an opaque
  origin, so `new Worker('./worker.js')` throws `SecurityError`, while a worker from a `blob:` URL the game creates
  runs (Chromium 159, a one-off check on 2026-12-13, not part of the suite).

The production headers of a game's files, this CSP included, have one source: `packages/game-kit/src/headers.ts`.
The conformance kit serves game files with it, and the games host (K9) reuses it.

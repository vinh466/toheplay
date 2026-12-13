---
id: RES-2026-12-07-offline-game-files
title: How can a sandboxed game, opened once, play offline?
status: closed
date: 2026-12-07
sources:
  - docs/plans/p1-product-reframe/log.md
  - docs/architecture/contracts/game-contract.md
  - docs/plans/m0-walking-skeleton/packets/k10-conformance.md
  - https://groups.google.com/a/chromium.org/g/blink-dev/c/5k1MAbyHvTg (read 2026-12-07)
  - https://webkit.org/blog/14403/updates-to-storage-policy/ (read 2026-12-07)
---

# How can a sandboxed game, opened once, play offline?

- **Depth:** R3, browser spike (time box: about 1 hour).
- **Asked for:** the owner's verdict on v1 PRD §5.5 (2026-12-07, [P1 log](../plans/p1-product-reframe/log.md)): a game
  the player opened once plays offline at MVP; how is decided before K5 starts.
- **Conclusion:** a service worker cannot serve a game in `sandbox="allow-scripts"`, measured in Chromium and WebKit.
  Three things did make `games/hello` play offline in both engines: the HTTP cache (best effort, no guarantee), the
  hub inlining the game into a `srcdoc` frame (keeps the sandbox, changes the build contract), and a per-game origin
  with `allow-same-origin` and the game's own service worker (works fully, drops the opaque origin). Options in §5.
- **Tags:** **[M]** measured in this spike; **[V]** an official page, read 2026-12-07; **[A]** builder's judgement;
  **[U]** not verified.

## 1. The question

The architecture loads each game from `games.<host>/<id>/<version>/` into `<iframe sandbox="allow-scripts">`
([ADR-0002](../decisions/0002-architecture-backbone.md), contract §6.1 G4). The game document has an opaque origin.
Which way of storing the game's files lets it start, finish the handshake and save while the device is offline?

## 2. What the specs and vendors say

- **[V]** Service Workers spec, quoted in Chromium's intent to ship "Create service worker client and inherit service
  worker controller for srcdoc iframe" (blink-dev, 2025-02-12): "Sandboxed iframes without the sandboxing directives,
  allow-same-origin and allow-scripts … result in having the active service worker value of null as their origin is
  an opaque origin."
- **[V]** WebKit storage policy (webkit.org, 2023-08-10): eviction is per origin, least recently used; Cache API,
  IndexedDB and service workers are in scope; "A cross-origin frame uses a different storage partition than the frame
  it is embedded in"; its quota "is currently 10% of the main frame's origin quota"; `persist()` is granted "based on
  heuristics like whether the website is opened as a Home Screen Web App". The HTTP cache is not bound by this quota.
- **[U]** Safari's 7-day cap on script-writable storage for sites without interaction, and whether a Home Screen web
  app is exempt: not re-read for this note. iOS Safari behaviour was not measured (Playwright WebKit on Linux is WPE,
  not iOS).

## 3. Setup

- Spike code outside the repo (`~/.claude/jobs/85ed703c/tmp/spike-offline/`): `node:http` servers on 127.0.0.1, a
  fake hub page plus a hub service worker (the hub page itself must load offline), and a copy of `games/hello/dist`
  (built from `7797a25`) with a probe module added. The probe checks `eval`, a second module, a relative image,
  `fetch` of its own folder and of another origin, storage, cookies, `navigator.serviceWorker` and `window.parent`.
- Browsers **[M]**: Playwright 1.65.2; Chromium 159.0.8154.6 (headless shell); WebKit 27.2 (WPE MiniBrowser). WebKit
  needed three system libraries the host lacks; they were extracted from Ubuntu packages without `sudo` and preloaded.
- Origins: hub `http://localhost:<A>`, games `http://127.0.0.1:<B>`, per-game `http://127.0.0.2:<C>`. These are
  **cross-site**, stricter than production, where `games.<host>` is same-site with the hub (storage partitioning
  keys on the top-level site). A same-site run (all on `localhost`, different ports) is in §4. HTTPS with real
  subdomains was not run `[U]`.
- The games host sends the K10 C3 + C5 headers, including `Cache-Control: public, max-age=31536000, immutable`. Runs
  with `no-store` instead isolate the HTTP cache from the service workers.
- Each run: load online, tap once (a `save` round trip), then `context.setOffline(true)` and open the hub in a new
  page. The restart variant closes the browser and relaunches the same profile offline. "Offline" was checked each
  time: a `fetch` from the hub to the games host failed.

## 4. Results

| # | Experiment | Chromium 159 | WebKit 27.2 | Evidence **[M]** |
| --- | --- | --- | --- | --- |
| 1 | Baseline, online | works | works | `hello` → `init` → `ready`, `save` → `saved`; `event.origin` `"null"`, `event.source` is the iframe |
| 1o | Offline, HTTP cache only (`immutable`), same session | works | **fails** | Chromium: all files 200, not from a SW. WebKit: `index.html` "WebKit encountered an internal error". Since 1r works, this may be how Playwright emulates offline in WebKit `[U]` |
| 1r | Offline, HTTP cache only, after a browser restart | works | works | Game files 200, not from a SW, in both |
| 1n | Offline, `no-store` | fails | fails | `index.html` request fails: the control case |
| 2 | SW on the games origin (registered by a non-sandboxed helper frame), sandboxed game | **fails** | **fails** | With `no-store`: the helper's SW was active, yet the frame's navigation to `index.html` went to the network and failed. With `immutable` it "works" only through the HTTP cache (no response from a SW) |
| A1 | Hub stores files (Cache Storage, hub origin); `srcdoc` with scripts and CSS inlined, meta CSP with hashes | partly | partly | Handshake and save work offline. A second module, a relative image and `fetch('./game.json')` fail: relative URLs resolve against the hub's page |
| A2 | Hub stores files; `blob:` document whose scripts and CSS are hub-made `blob:` URLs | **fails** | **fails** | Online already: "Not allowed to load local resource: blob:…" for every subresource; the game never starts |
| A3 | A1 plus an import map of the other modules as `data:` URLs | works (modules) | works (modules) | Handshake, save and the second module work offline; a relative image and `fetch` of own files still fail |
| B | Per-game origin, `sandbox="allow-scripts allow-same-origin"`, the game's own SW (`no-store`) | works | works | Offline: every game file 200 from the SW; `event.origin` is the game's origin |
| B/A3/1 | The restart variant of 1, A3 and B | works | works | Same as above after relaunching the profile offline |

Same-site run (hub, games and per-game origin all `localhost`, different ports; `immutable`) **[M]**: the same
outcome in every row: 1o works in Chromium and fails in WebKit; 2 plays only through the HTTP cache in Chromium (no
response from a SW) and fails in WebKit; A3 and B work in both; A2 fails in both.

Storage partitioning **[M]**: Playwright 1.65 turns off Chromium's `ThirdPartyStoragePartitioning` by default
(`chromiumSwitches.ts`), and real Chrome has it on. Rerun in Chromium with it on (cross-site, `no-store`): 2 fails, A3
works, B works with every game file from the game's SW. WebKit has no such switch.

Further facts **[M]**, both engines unless named:

- **The hub's own SW never sees the sandboxed frame's requests.** In A1 and A3 the frame's requests to the hub origin
  (`./pixel.png`, `./game.json`) went to the network; the hub SW's log has none of them.
- **The `#hub=` fragment.** A `srcdoc` document's URL is `about:srcdoc`, so the SDK finds no `#hub=` and fails with
  `no-hub`. The hub must inject a first script `history.replaceState(null, '', 'about:srcdoc#hub=…')`; a relative
  `'#hub=…'` resolves against the hub's page and silently does nothing.
- **CSP in force.** With the production header (1, B) `eval` and `new Function` are blocked and a `fetch` to another
  origin is refused by `connect-src`. In A1/A3 a meta CSP gives the same results for `eval` and outside `fetch`, but a
  meta CSP cannot carry `sandbox` or `frame-ancestors`, and A3 needs `script-src data:`, which lets the game run any
  `data:` script: no stronger than allowing `eval`. In `srcdoc`, `'self'` means the hub's origin in Chromium
  (`fetch` to the hub reached the network) but not in WebKit (refused by CSP).
- **By-product for K10 C3:** in WebKit, a sandboxed document from the games host cannot `fetch('./game.json')`:
  refused by `connect-src 'self'`, while scripts and images under `'self'` load. Chromium allows it. So WebKit does not
  match `'self'` to the response URL for `connect-src` in an opaque-origin document; C3's fallback (name the games
  origin instead of `'self'`) applies.
- **What B opens up.** The game can use `localStorage`, IndexedDB, Cache Storage and a SW on its own origin.
  `document.cookie` wrote nothing in the cross-site run and wrote a cookie in the same-site run. Reading
  `window.parent.location` or `document` still throws (cross-origin). Nothing stops the game from keeping state
  outside `save()`, so contract §11 "persist only through `save()`" is no longer enforced by the browser.
- `[A]`, not measured: in production a per-game host `<id>.games.<host>` is same-site with the hub, so a game could
  set a cookie with `Domain=<host>` that the hub then receives (cookie tossing), unless the game hosts sit under a
  separate registrable domain.

## 5. Costs of the approaches that work

| | HTTP cache (1o/1r) | Hub-inlined `srcdoc` (A1/A3) | Per-game origin + own SW (B) |
| --- | --- | --- | --- |
| Offline guarantee | None: evictable at any time, size-capped, cleared with "browsing data" `[U]` on how long it lasts on iOS | As long as the hub origin's Cache Storage lasts (WebKit LRU eviction, §2) | As long as the game origin's partitioned storage lasts; WebKit gives a cross-origin frame 10% of the main frame's quota (§2) |
| Sandbox | Unchanged | Unchanged (opaque origin) | **Weakened**: real origin, storage, SW, cookies on its own origin |
| CSP | Header, unchanged | Meta CSP only: no `sandbox`, no `frame-ancestors`; A3 needs `script-src data:` | Header; `sandbox allow-scripts allow-same-origin` |
| Contract changes | None (C3 already sets `immutable`) | §2/§11: a game build must have no relative URL outside its module graph (assets inlined as `data:`, no `fetch` of own files); §6.2: the hub writes `#hub=` by script; new hub code to store, hash and inline | §6.1 G4 rewritten (G4 means opaque origin today); §6.2 `event.origin` becomes the game origin; §11 "persist only through `save()`" becomes a rule the kit checks, not one the browser enforces; the game ships a SW (SDK or kit provides it) |
| Delivery | None | None: the games host stays; the hub fetches with CORS (already `*`) | A host per game: wildcard DNS and TLS (`*.games.<host>`), routing by host; per-game origins also partition the HTTP cache and storage per game |
| Risk | Players believe "offline" and it is not there | Build constraints bite large games (audio, WebAssembly) `[A]`; two code paths (online URL vs offline inline) `[A]` | A game can keep data in its origin outside `save()`; cookie tossing to the hub unless games use a separate registrable domain `[A]`; one `allow-same-origin` mistake on a shared host makes games same-origin with each other `[A]` |

## 6. Options for the owner

1. **Offline at MVP through the HTTP cache only.** No contract change; C3 already sends `immutable`. Cost: none.
   Risk: no guarantee; WebKit did not serve the cache in one of the two offline modes measured; the promise may break
   silently on iOS `[U]`. Fits "best effort, not promised" copy, not the §5.5 verdict as written.
2. **Hub stores and inlines the game (A3).** Keeps the opaque-origin sandbox. Cost: hub store/inline code, a build
   rule for games (one module graph, assets inlined), a meta-CSP that is weaker than the header (`data:` scripts, no
   `frame-ancestors`); offline and online paths differ unless the hub always inlines. Risk: medium `[A]`.
3. **Per-game origin with `allow-same-origin` and the game's own SW (B).** Works fully in both engines. Cost: G4/§6/§11
   rewrite, wildcard DNS/TLS and per-host routing, an SDK-provided SW. Risk: the browser no longer enforces "no
   storage outside `save()`"; needs an ADR (expensive to reverse).
4. **Offline game files after MVP.** Ship MVP with the HTTP cache as a free bonus (option 1, not promised in copy),
   and decide 2 vs 3 with more data (game sizes, iOS measurements). Cost: none now. Risk: reverses the §5.5 verdict;
   the owner decides.

## 7. Recommendation (builder's)

`[A]` Option 2 if the §5.5 verdict stands: it keeps the security property the contract is built on (the browser
enforces the sandbox) and needs no new hosts. Before K5, measure it on a real iPhone and with a bigger game
(audio/WebAssembly), and decide whether the hub always inlines (one path) or only offline. Option 3 is the fallback if
the build constraints prove too tight. Option 1 alone does not meet the verdict. Confidence: medium; the spike used one
tiny game, headless engines on Linux, and cross-site origins.

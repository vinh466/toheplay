# Packet K10: Minimal conformance kit

- **Milestone:** M0, the walking skeleton.
- **Tier:** T2: the owner reads this packet before the work starts; the master reviews the diff. Except **C5**, which
  changes what a game may do (contract §11) and so is T3: the owner decides it before the work starts.
- **Worker:** `builder`, effort medium (the contract is written; this packet checks it in real browsers).
- **Depends on:** K4 merged. One dependency, Playwright 1.65 (ADR-0006), so it takes a turn in the lockfile queue.

## Goal

`packages/game-kit`: serve a built game with the production headers, host it in a fake hub, and check it against
protocol 1 in real browsers. It turns the contract's `[U]` items into checked facts, fixes the production headers of
game files in one place that K9 reuses, and runs in CI for every game under `games/`.

## Read first

- `AGENTS.md`, `docs/guides/development.md`.
- `docs/architecture/contracts/game-contract.md`, all of it, especially §4.4 (exact senders), §5 (sequence and the
  10-second limit), §6 (sandbox, origins, CORS, session binding), §8 (save limits), §9 (seed and the pinned vectors),
  §11 (must and must not).
- `docs/questions.md` Q-023 (binding a session to one document; option 1, a `MessagePort`, is `[U]` until K10).
- ADR-0002 (the shape and rule 3), ADR-0006 (Playwright 1.65).
- The M0 log, K4 entry: what K4 left for K10 (L3, M7 and the browser checks).
- `packages/contract`, `packages/game-sdk`, `packages/rules`, `games/hello`.

## Decisions

Proposed by the master and accepted by the owner as written (2026-12-07, after reading PR #11: "ok hết, merge và
làm đi").

| # | Point | Proposal | Why |
| --- | --- | --- | --- |
| C1 | Browsers | Chromium and WebKit in M0; Firefox later `[A]`. Playwright's WebKit on Linux is not iOS Safari (another network and storage stack), so a pass is evidence, not proof, for iPhones | Phones are the target (v1 PRD §1): Chrome on Android and Safari on iPhone. Each browser adds CI time |
| C2 | Shape | `packages/game-kit` holds: a static server on `node:http` that serves a `dist/` folder at `/<id>/<version>/` with the production headers and a correct MIME map (`.js` as `text/javascript`, `.wasm`, `.json`, images, fonts); a fake hub page on another origin; a Playwright suite that takes the folder as input. A root script and a CI job run it for every `games/*` | No dependency beyond Playwright. The same server and headers serve as the reference for the games host in K9 |
| C3 | Production headers of game files | One exported source, `packages/game-kit/src/headers.ts`, a function of the players' origin (the kit passes its fake hub's origin): `Content-Security-Policy` with `sandbox allow-scripts`, `default-src 'none'`, `script-src 'self'` (plus C5), `style-src 'self'` (plus C5), `img-src 'self' data: blob:`, `media-src 'self' blob:`, `font-src 'self'`, `connect-src 'self'`, `worker-src` (C5), `base-uri 'none'`, `form-action 'none'`, `frame-ancestors <players' origin>`; `Access-Control-Allow-Origin: *` (contract §6.3); `X-Content-Type-Options: nosniff`; `Referrer-Policy: no-referrer`; `Cache-Control: public, max-age=31536000, immutable` (builds are immutable). By CSP3, `'self'` matches the response URL's origin even in a sandboxed document; if a browser disagrees, the games origin itself replaces `'self'` | Enforces "no eval, no inline scripts" (contract §11) and the K4 finding M7 in the browser. One source avoids drift between the kit and the games host |
| C4 | Checks | Each a separate test: handshake within 10 s; the first `hello` matches the manifest; every game message passes `exactGameMessageSchema`; a save round-trips and every save gets an answer (L3); `pause` and `resume` are delivered; no request leaves `/<id>/<version>/`; no CSP violation and no uncaught error; the pinned Mulberry32 vectors match in each browser. Probes that record facts per browser without failing a game: the CORS answer (a module script loads with `*` and fails without it), `#hub=` decoding, self-navigation (contract §6.2), and Q-023 option 1 (the fake hub transfers a `MessagePort`; after the frame navigates itself, the new document cannot post on it) | The M0 plan row (handshake ≤ 10 s, no outside requests) plus what the K4 review and Q-023 left to K10 |
| C5 | What a game may run (T3, contract §11) | Allow `'wasm-unsafe-eval'` in `script-src` (WebAssembly compilation, not JS `eval`), `'unsafe-inline'` in `style-src` (styles only; no script runs from it), and `worker-src 'self' blob:`. Contract §11 states it in the same PR. The alternative: the strict set, and §11 says games may not use WebAssembly, inline styles or blob workers | The frame has an opaque origin and holds no secrets, and `img-src`, `font-src` and `connect-src` stay `'self'`, so inline styles cannot send data out. The v1 input lets a game "be written in anything that runs in a browser", with a raw protocol for non-JS engines (v1 PRD §10), which usually ship WebAssembly. Allowing later is additive; forbidding later breaks games that shipped |

## Scope

**In:**

1. `packages/game-kit` (`@toheplay/game-kit`, private): the server, the fake hub, the headers (C3, C5), the suite
   (C4), and a script `conformance <dist-dir>`.
2. `packages/rules`: move the pinned Mulberry32 vectors out of the test into an exported `src/vectors.ts`, used by
   both its own test and the kit. No change in behaviour.
3. A root script `pnpm conformance` that runs the suite for every `games/*/dist` after the build, and a CI job
   `conformance` that installs the Playwright browsers (cached by version) and runs it.
4. `docs/architecture/contracts/game-contract.md`: replace each `[U]` the suite settles with the fact and the test
   that proves it; record C5 in §11 as the owner decides it. Nothing else normative changes. If a check shows the
   contract is wrong, stop and report it.
5. `docs/questions.md` Q-023: add what the `MessagePort` probe found, per browser. The status stays as it is.
6. `docs/guides/development.md`: a section "Conformance".
7. Catalog: Playwright 1.65.x (the package the builder picks: `@playwright/test` or `playwright`), exact version.

**Out:**

- The real hub (K5), the games host and its image (K9), Firefox, visual or performance checks.
- Any other dependency. A new one is a stop: report it.

## Paths you may change

`packages/game-kit/**`, `packages/rules/**` (the vectors only), `games/*/package.json` (scripts only), `package.json`
(scripts only), `pnpm-workspace.yaml`, `pnpm-lock.yaml` (through pnpm only), `turbo.json`, `.github/workflows/ci.yml`,
`docs/architecture/contracts/game-contract.md` (`[U]` items and C5 in §11 only), `docs/questions.md` (Q-023 only),
`docs/guides/development.md`.

## Done when

Run with Node 26:

- `pnpm install --frozen-lockfile`, then `pnpm verify` and `pnpm conformance` pass locally. Paste the tails, with the
  time the suite took.
- A broken copy of `games/hello` (in a test fixture: an inline script, an outside request, a wrong `hello`) fails the
  matching checks.
- `node scripts/check-docs.ts` passes.
- The master, not the builder: CI runs the `conformance` job green on the pull request.

## Constraints

- The servers bind to `127.0.0.1` on free ports; never 80, 443 or 5432. No Docker.
- Install browsers with `pnpm exec playwright install chromium webkit`. If system packages are missing, stop and
  report the list; never use `sudo` or `--with-deps` on the owner's host. CI installs them on `ubuntu-latest`.
- Never weaken a check. Do not commit, push or open a PR. Do not start file watchers.

## Report

Return: the files changed; the commands run with the tails of their output; the versions resolved; each `[U]` item
and probe with its answer per browser and the test that proves it; the final header values; every deviation and why;
open questions.

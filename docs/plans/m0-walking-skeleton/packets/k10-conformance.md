# Packet K10: Minimal conformance kit

- **Milestone:** M0, the walking skeleton.
- **Tier:** T2. The owner reads this packet before the work starts; the master reviews the diff.
- **Worker:** `builder`, effort medium (the contract is written; this packet checks it in real browsers).
- **Depends on:** K4 merged. One dependency, Playwright 1.65 (ADR-0006), so it takes a turn in the lockfile queue.

## Goal

`packages/game-kit`: serve a built game with the production headers, host it in a fake hub, and check it against
protocol 1 in real browsers. It turns the contract's `[U]` items into checked facts, fixes the production headers of
game files in one place that K9 reuses, and runs in CI for every game under `games/`.

## Read first

- `AGENTS.md`, `docs/guides/development.md`.
- `docs/architecture/contracts/game-contract.md`, all of it, especially §4.4 (exact senders), §5 (sequence and the
  10-second limit), §6 (sandbox, origins, CORS), §8 (save limits), §9 (seed and the pinned vectors), §11 (must and
  must not).
- ADR-0002 (the shape and rule 3), ADR-0006 (Playwright 1.65).
- The M0 log, K4 entry: what K4 left for K10 (L3, M7 and the browser checks).
- `packages/contract`, `packages/game-sdk`, `packages/rules`, `games/hello`.

## Decisions

| # | Point | Proposal | Why |
| --- | --- | --- | --- |
| C1 | Browsers | Chromium and WebKit in M0; Firefox later `[A]` | Phones are the target (v1 PRD §1): Chrome on Android and Safari on iPhone. Each browser adds CI time |
| C2 | Shape | `packages/game-kit` holds: a static server on `node:http` that serves a `dist/` folder at `/<id>/<version>/` with the production headers; a fake hub page on another origin; a Playwright suite that takes the folder as input. A root script and a CI job run it for every `games/*` | No dependency beyond Playwright. The same server and headers serve as the reference for the games host in K9 |
| C3 | Production headers of game files | One exported source in `packages/game-kit/src/headers.ts`: `Content-Security-Policy` with `sandbox allow-scripts`, `default-src 'none'`, `script-src 'self'`, `style-src 'self'`, `img-src 'self' data: blob:`, `media-src 'self' blob:`, `font-src 'self'`, `connect-src 'self'`, `base-uri 'none'`, `form-action 'none'`, `frame-ancestors <players' origin>`; `Access-Control-Allow-Origin: *` (contract §6.3); `X-Content-Type-Options: nosniff`; `Referrer-Policy: no-referrer`; `Cache-Control: public, max-age=31536000, immutable` (builds are immutable). How `'self'` behaves in a sandboxed document is `[U]`: the suite checks it and the builder adjusts within this list | Enforces "no eval, no inline scripts" (contract §11) and the K4 finding M7 in the browser. One source avoids drift between the kit and the games host |
| C4 | Checks | Each a separate test: handshake within 10 s; the first `hello` matches the manifest; every game message passes `exactGameMessageSchema`; a save round-trips and every save gets an answer (L3); `pause` and `resume` are delivered; no request leaves `/<id>/<version>/`; no CSP violation and no uncaught error; the pinned Mulberry32 vectors match in each browser. Probes that record facts without failing a game: the CORS answer (a module script loads with `*` and fails without it), `#hub=` decoding, and self-navigation (contract §6.2, the session-binding question) | The M0 plan row (handshake ≤ 10 s, no outside requests) plus what the K4 review left to K10 |

## Scope

**In:**

1. `packages/game-kit` (`@toheplay/game-kit`, private): the server, the fake hub, the headers (C3), the suite (C4),
   and a script `conformance <dist-dir>`.
2. A root script `pnpm conformance` that runs the suite for every `games/*/dist` after the build, and a CI job
   `conformance` that installs the Playwright browsers (cached by version) and runs it.
3. `docs/architecture/contracts/game-contract.md`: replace each `[U]` the suite settles with the fact and the test
   that proves it; nothing normative changes. If a check shows the contract is wrong, stop and report it.
4. `docs/guides/development.md`: a section "Conformance".
5. Catalog: Playwright 1.65.x (the package the builder picks: `@playwright/test` or `playwright`), exact version.

**Out:**

- The real hub (K5), the games host and its image (K9), Firefox, visual or performance checks.
- Any other dependency. A new one is a stop: report it.

## Paths you may change

`packages/game-kit/**`, `games/*/package.json` (scripts only), `package.json` (scripts only), `pnpm-workspace.yaml`,
`pnpm-lock.yaml` (through pnpm only), `turbo.json`, `.github/workflows/ci.yml`,
`docs/architecture/contracts/game-contract.md` (`[U]` items only), `docs/guides/development.md`.

## Done when

Run with Node 26:

- `pnpm install --frozen-lockfile`, then `pnpm verify` and `pnpm conformance` pass locally. Paste the tails, with the
  time the suite took.
- A broken copy of `games/hello` (in a test fixture: an inline script, an outside request, a wrong `hello`) fails the
  matching checks.
- CI runs the `conformance` job green on the pull request.
- `node scripts/check-docs.ts` passes.

## Constraints

- The servers bind to `127.0.0.1` on free ports; never 80, 443 or 5432. No Docker.
- Never weaken a check. Do not commit, push or open a PR. Do not start file watchers.

## Report

Return: the files changed; the commands run with the tails of their output; the versions resolved; each `[U]` item
with its answer and the test that proves it; the final header values; every deviation and why; open questions.

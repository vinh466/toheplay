# Packet K4: Game Contract (minimal), SDK, rules and `games/hello`

- **Milestone:** M0, the walking skeleton.
- **Tier:** T3 (contract, ADR-0002 rule 2). The owner reads this packet and decides the points under "Decisions for
  the owner" before any work starts; the owner merges.
- **Worker:** `builder`, effort high (a contract that the hub, the SDK and the kit must fit).

## Goal

The smallest Game Contract that lets the walking skeleton run: a manifest, a handshake, `save()`, and pause and
resume, over `postMessage`. With it come the SDK a game imports, the pure rules interface with a seeded RNG, and one
minimal game, `games/hello`, built as a static folder. K5 (the Play hub) and K10 (conformance) build on it.

## Read first

- `AGENTS.md`, `docs/guides/development.md`.
- ADR-0002 (`docs/decisions/0002-architecture-backbone.md`): the shape, the repository layout, rules 2 (contracts are
  artefacts), 3 (games never reach the server) and 4 (rules are pure).
- ADR-0006 (`docs/decisions/0006-stack-baseline.md`): Zod 4, and `zod/mini` inside the game SDK.
- `docs/architecture/overview.md`.
- `archive/v1/tohe-PRD.md` §10 (L495–600): the v1 game platform. It is an input, not the spec: take only what this
  packet names, and cite it as `v1 PRD §10`.

## Decisions for the owner

Proposed by the master and accepted by the owner as written (2026-12-07, after reading PR #5: "ok chốt merge").

| # | Point | Proposal | Why |
| --- | --- | --- | --- |
| G1 | What a game is | A folder of static files served at `games.<host>/<id>/<version>/`: an entry HTML file, `game.json`, assets; every URL relative; a build is immutable | v1 PRD §10.1; ADR-0002 shape |
| G2 | Manifest, protocol 1 | `id` (kebab-case), `version` (semver), `protocol: 1`, `entry` (relative path), `title` (`vi`, `en`), `capabilities` (M0 knows only `save`), `budgets.saveBytes` (default 64 KiB `[A]`). Unknown fields are refused | The v1 manifest also had scores, rooms, entries, themes, orientation and asset packs; each comes back with its feature, as an additive change |
| G3 | Messages, protocol 1 | Game → hub: `hello` (protocol, id, version), `ready`, `save` (request id, data). Hub → game: `init` (protocol, seed, last save or none, locale, muted), `saved` (request id, ok or an error code), `pause`, `resume`. Every message is one plain object with a `tohe` marker and a `type`; anything else is ignored | The handshake, `save()` and pause of the M0 goal; theme, scores and rooms come later |
| G4 | Sandbox | The iframe gets `sandbox="allow-scripts"` only: the game runs on an opaque origin, so it cannot read storage or cookies or reach the hub's origin | Enforces "persist only through `save()`" (v1 PRD §10.2) by the browser, not by review |
| G5 | Origin checks | The hub accepts a message only when `event.source` is its own iframe's window. The game learns the hub's origin from its URL fragment (`#hub=<origin>`), posts only to it, and accepts only messages from `window.parent` with that origin | A sandboxed game cannot see the hub's origin otherwise. A forged fragment gains nothing: a game holds no secrets |
| G6 | Versions | `protocol` is an integer. Adding optional things keeps the number; a breaking change takes a new one, and the hub supports N and N−1. M0 has only 1 | v1 PRD §10.5; ADR-0002 rule 2 |
| G7 | Seed and RNG | The hub sends a 32-bit unsigned seed. `packages/rules` gives a small seeded PRNG of our own (no dependency) and the `Rules<State, Move>` interface: `init(seed)` and `apply(state, move)`, both pure | ADR-0002 rule 4; the same code runs in the browser and in a Node worker |

Assumption to check in this packet `[A]`: a module script loaded by an opaque-origin document needs CORS, so the
games host must send `Access-Control-Allow-Origin: *` (it carries no cookies, so this exposes nothing). The builder
verifies it against the HTML spec or MDN and writes the answer into the contract doc; K9 and K10 apply it.

## Scope

**In:**

1. **`docs/architecture/contracts/game-contract.md`**, front-matter `id: ARCH-game-contract`, `status: proposed`,
   `date`, `sources`. It is the spec of protocol 1 as decided above: the manifest, every message with its fields and
   direction, the sequence (load → `hello` → `init` → `ready` → play, with `save`/`saved`, `pause`/`resume`), the
   sandbox and origin rules, the 10-second handshake limit (v1 PRD §10.4), error codes, budgets, versioning, and the
   game's must and must-not list for M0 (from v1 PRD §10.2, only what protocol 1 covers). Link it from
   `docs/architecture/overview.md`.
2. **`packages/contract`** (replaces the K1 stub): Zod 4 schemas for the manifest and for every message;
   `PROTOCOL_VERSION`; TypeScript types inferred from the schemas; a generated JSON Schema of the manifest checked in
   at `packages/contract/schema/game-manifest.schema.json`, with a test that fails when it is out of date and a script
   that regenerates it. The hub side (K5) uses these schemas.
3. **`packages/game-sdk`**: what a game imports. Depends only on `@toheplay/contract`, and validates with `zod/mini`.
   - API: `connect(options) → Promise<Session>`, where the session holds `seed`, the last save, `locale`, `muted`,
     and has `save(data) → Promise<void>`, `onPause(cb)`, `onResume(cb)`.
   - Sends `hello`, retries it until `init` arrives, fails after 10 s.
   - Talks through a small injected port (`post`, `onMessage`), with a thin browser binding over `window.parent`. The
     logic is tested in Node through a fake port, so no DOM test library is needed.
   - Refuses a save larger than the declared budget before sending it.
4. **`packages/rules`**: the `Rules<State, Move>` interface and the seeded PRNG (G7). No I/O, DOM, time or randomness.
   A test runs the same seed and moves in the main thread and in a `worker_threads` Worker and compares the states.
5. **`games/hello`**: the minimal game.
   - `rules/`: a pure counter, with a target drawn from the seed.
   - `client/`: plain TypeScript and DOM, no framework: a button that counts taps, shows the target, saves after each
     tap through the SDK, stops on `pause`, and restores the last save from `init`.
   - `game.json` declaring `save`.
   - Built by Vite with `base: './'` into `dist/`, a self-contained static folder. A test fails when a built file
     holds an absolute `http:` or `https:` URL.
   - `docs/product/games/hello.md` from `docs/templates/game.md`, marked as the technical reference game, not a
     product.
6. **Catalog:** add `zod` 4.6.x and `vite` 8.4.x, exact versions, to `pnpm-workspace.yaml`.

**Out:**

- The hub side (K5), the conformance kit and the production CSP (K10), the games host and Dockerfiles (K9).
- Capabilities other than `save`; themes, scores, rooms, entries, ranked runs, telemetry, the shell.
- Any dependency other than `zod` and `vite`. A new one is a stop: report it.

## Paths you may change

`docs/architecture/contracts/**`, `docs/architecture/overview.md` (a link), `docs/product/games/hello.md`,
`packages/contract/**`, `packages/game-sdk/**`, `packages/rules/**`, `games/hello/**`, `pnpm-workspace.yaml`,
`pnpm-lock.yaml` (through pnpm only), `turbo.json` (outputs only, if `games/hello` needs them).

## Done when

Run with Node 26 (`export PATH="$HOME/.nvm/versions/node/v26.13.1/bin:$PATH"`):

- `pnpm install --frozen-lockfile` after the change, then `pnpm verify`, pass. Paste the tail.
- Tests prove:
  - the schemas accept every message and manifest example in the contract doc and refuse unknown types, unknown
    fields, a wrong `protocol` and an oversized save;
  - the SDK completes the handshake with a fake hub, retries `hello`, fails after 10 s (with fake timers), and
    delivers `pause` and `resume`;
  - the rules give the same state for the same seed and moves in the main thread and in a Worker, and a different
    state for another seed;
  - the checked-in JSON Schema is current;
  - `games/hello/dist` holds `index.html` and `game.json`, and no absolute URL.
- `node scripts/check-docs.ts` passes.

## Constraints

- `game-sdk` and `rules` stay tiny: no dependency outside `@toheplay/contract` (and `zod/mini` through it). Report
  the built size of `game-sdk`.
- Erasable TypeScript only (the K1 base config). Never weaken a check.
- Do not commit, push or open a PR. Do not start file watchers.

## Report

Return: the files changed; the commands run with the tails of their output; the versions resolved; the answer to
the CORS assumption with its source; the SDK's built size; every deviation from this packet and why; open questions.

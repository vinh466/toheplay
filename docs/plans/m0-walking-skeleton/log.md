# M0 log

Append-only. Newest last.

- **2026-12-07.** M0 opened after the owner accepted the architecture ("dùng nó để bắt đầu đi"). K1 (foundation) and
  K7 (identity spec) start in parallel: K7 is docs only, so it does not touch the lockfile.
- **2026-12-07.** K1 built by `builder` at effort medium in 1 round. The master re-ran the checks on Node 26.13.1:
  - a fresh `pnpm install --frozen-lockfile`;
  - `pnpm verify`, and the Turborepo tasks again with `--force`.
  All passed. pnpm switches itself to 12.26.0 from `packageManager`.
  Accepted deviations:
  - Markdown formatting is off in Biome, because it would break the front-matter regex in `check-docs.ts`.
  - Each package runs its own `tsc` instead of project references. `tsc -b` works with TypeScript 7.0.2, but Turbo's
    `^build` already orders the packages.
  - One `!` became `?? ''` in `check-docs.ts`.
  - Biome's `preset: recommended`.
  Turborepo shares its cache across worktrees in the main checkout's `.turbo/`, which is now ignored.
- **2026-12-07.** The owner approved K1 and K7 in chat ("3 và 4 tôi ok nha, merge đi ivaf tiếp tục"). K1 merged as
  PR #3.
- **2026-12-07.** K7 built by `builder` at effort high in 2 rounds, reviewed by `reviewer` at effort high (no
  critical; 4 high, 10 medium, 13 low, 9 nits, all fixed in round 2). The owner accepted the spec with D1–D5 (same
  message as above); `docs/architecture/identity.md` is now `accepted` and merged as PR #4. Q-011 to Q-021 stay open;
  the §12 defaults apply until they are answered. K8 is unblocked on the identity side.
- **2026-12-07.** Packets K3 (API skeleton, T2) and K4 (Game Contract, T3) written for the owner to read. K3 settles
  ADR-0003's open migration and database-type choices (A1–A5); K4 proposes protocol 1 (G1–G7). Both change the
  lockfile, so they run one at a time, K4 first (K5 and K10 need it), then K3 once K2 is merged. K6 waits its turn
  in the lockfile queue.
- **2026-12-07.** K2 opened. The master chose Caddy with its internal CA for local HTTPS (identity spec §5.2 left the
  tool to K2), hosts `toheplay.localhost` and `games.toheplay.localhost`, and ports off 80, 443 and 5432. K2 changes
  no lockfile, so one lockfile packet may run beside it.
- **2026-12-07.** K2 built by `builder` at effort medium. Rounds 1 and 2 changed nothing: the harness pinned the
  worker to the master's worktree, which had moved on (see `docs/lessons.md`). Round 3 ran in its own worktree and
  passed every check. The master re-ran `pnpm verify`, `compose config`, `caddy validate`, and `stack:up`, the
  `/__stack` and `/api/x` calls, `select version()` and `stack:reset`; the other projects' containers were unchanged.
  Images: `postgres:19.0-alpine` and `caddy:2.11.9-alpine` (Docker Hub, 2026-12-07). Accepted deviations:
  - Caddy's `http_port` is fixed at 8480 with redirects off, so no HTTP listener opens; not an env value.
  - Extra global options `local_certs` and `skip_install_trust`.
  - `stack.ts` passes `-p toheplay`, which beats `COMPOSE_PROJECT_NAME`; `up`, `down` and `reset` ignore extra
    arguments, so `--remove-orphans` cannot slip in.
- **2026-12-07.** The owner merged K2 (PR #6) and accepted packets K3 and K4 as written, G1–G7 and A1–A5 included
  ("ok chốt merge"). K2 is done; K4 starts (it is first in the lockfile queue); K3 follows K4; K6 waits for its
  packet.
- **2026-12-07.** K4 started: `builder` at effort high, in its own worktree. Packet K6 (Site app, T2) written for the
  owner to read (S1–S5). K6 now also depends on K4, because the game page validates `games/hello/game.json`; it runs
  after K3 in the lockfile queue.
- **2026-12-07.** K4 built by `builder` at effort high in 2 rounds, reviewed by `reviewer` at effort high: no
  critical; 2 high, 7 medium, 7 low, some nits. Round 2 fixed, before merge:
  - H1: readers strip unknown fields and read any error code, senders are exact, so optional additions keep the
    protocol number;
  - H2: the spec now says a sandboxed frame can navigate itself and that the hub binds a session to one document. How
    is Q-023, decided before K5 builds the hub;
  - M1–M5: a 1 MiB cap on the save budget (v1), raw-input size and depth checks (the `__proto__` bypass and a
    deep-nesting throw), save scope across versions, length limits;
  - L1, L2, L4, L6 and the nits.
  The master spot-checked the save-data check and the reader/sender split, and re-ran `pnpm install
  --frozen-lockfile` and `pnpm verify`. Left for later packets, each to be named in its packet:
  - K5: a shared helper that classifies a refused save (M6); save flood control (L7); the Q-023 binding;
  - K8: U+0000 and lone surrogates against `jsonb` (L5); the server enforces the same save limits;
  - K9/K10: `Content-Security-Policy: sandbox allow-scripts; frame-ancestors` on game files (M7);
  - K10: a `save()` timeout or a check that the hub answers every save (L3); in browsers, the CORS answer, the
    `#hub=` flow, `"*"` reaching the frame, self-navigation, and the pinned Mulberry32 vectors.
- **2026-12-07.** K3 built by `builder` at effort high in 1 round, on top of the K4 branch so it did not wait for PR #8
  (both change the lockfile). The builder ran the full round: `pnpm verify` with the integration tests, `stack:up`,
  `db:migrate`, `dev`, `/api/health/ready` through Caddy (200), `stack:reset`; the forbidden boundary fixture fails.
  The master reviewed the diff and re-ran `pnpm install --frozen-lockfile` and `pnpm verify` (15 tasks, 142 tests;
  no test container left behind, the other projects' containers unchanged). Versions (npm, 2026-12-07): hono 4.13.23,
  `@hono/node-server` 2.1.11, `@hono/zod-openapi` 1.6.4, kysely 0.29.9, pg 8.23.1, pino 10.4.0,
  `@testcontainers/postgresql` 12.2.2. Deviations the master accepted, inside the packet:
  - `allowBuilds` in `pnpm-workspace.yaml` **denies** the install scripts of `cpu-features`, `protobufjs` and `ssh2`
    (transitive, through Testcontainers), which pnpm 12 refuses to leave undecided; the tests pass without them.
  - Every API error is `{"error": "<snake_case code>"}`, the identity spec's shape; a 5xx never carries detail. The
    503 of `/api/health/ready` is `{"status": "unavailable"}`. Both are now in `openapi.json`.
  - The boundary fixtures run under `node --test` from `pnpm check:boundaries`; the check also refuses `#` subpath
    imports and computed `import()`, which it cannot follow.
  - The integration tests read the Postgres image tag from `deploy/compose/compose.yaml`: one source.
  - Migrations are a static record per module, run with a Kysely bound to the module's schema; raw `sql` names its
    schema itself (`apps/api/src/modules/README.md`).
- **2026-12-07.** The owner handed the master the day-to-day calls: "ok giờ bạn tự làm việc, chốt các giả định an
  toàn mang tính hiệu quả và nâng cấp lẫn ổn định, đến các quyết định chặn thì báo tôi, làm đi". T3 decisions and
  packet reads stay with the owner (working-with-agents guide); the master settles what sits inside an accepted
  packet. Packets written for the owner:
  - **K8** (T3): device profiles as the identity spec marks [M0], plus the outbox and jobs that K3 left out but the
    spec assumes (identity §3.11 says K3 provides the outbox `[A]`). Decisions I1–I7.
  - **K11** (T3, new): saves were in K8's row, but no document specifies the server side of saves, so they get their
    own packet and the first save-sync spec. Decisions V1–V8. K5 now depends on K11. K3's packet still says "K8
    then only adds the `identity` and `saves` modules"; it is accepted and stays as written.
  - **K10** (T2, with one T3 point, C5: whether games may use WebAssembly, inline styles and blob workers).
    Decisions C1–C5.

  A `reviewer` at effort high read the three packets before the owner: no critical; 4 high, 8 medium, 11 low, 4
  nits, all applied. The highs: retention would have deleted players who only sync saves (the resolver now marks
  use and renews the cookie); K10's CSP hid a contract rule (now C5); K11 needs K4 and a lockfile turn; no body
  limit before JSON parsing (now a platform limit, raised only on the save route).

  Lockfile queue (proposed): K3 (built, PR #10), then K10 or K6, whichever the owner accepts first, then K8, then K11.
- **2026-12-07.** The owner accepted K4 and asked the master to merge: "ok hết, merge và làm đi". The Game Contract
  is `accepted`, with the builder's choices inside G1–G7. Q-023 is resolved with option 1, a `MessagePort` in `init`;
  the SDK and the hub move to it in K5, before any game build ships. K4 is done (PR #8).
- **2026-12-07.** Same message: the owner accepted K3 with the deviations logged above. `main` was merged into the K3
  branch (squash merges, so no rewrite of a pushed branch), and K3 is done (PR #10).
- **2026-12-07.** Same message: the owner accepted packets K8 (I1–I7), K11 (V1–V8) and K10 (C1–C5) as written. C5
  is the T3 point: games may use WebAssembly (`'wasm-unsafe-eval'`), inline styles and blob workers; K10 writes it
  into Game Contract §11. I7 and V8: the accepted packets are the decision records, no new ADR. Lockfile queue, with
  the critical path first: K8 (next), K11, then K6 and K10 while the K5 packet is read, then K5, then K9.
- **2026-12-07.** Same message: the owner accepted packet K6 (S1–S5) as written (PR #7). It waits its turn in the
  lockfile queue, after K8 and K11.
- **2026-12-07.** Offline game files, before K5 (P1 §5.5 verdict). A `scout` at effort low found that the Service
  Workers spec gives a sandboxed frame without `allow-same-origin` no service worker; a `builder` at effort high ran a
  browser spike (Chromium 159, WebKit 27.2, Playwright 1.65.2, outside the repo) and wrote
  [the note](../../research/2026-12-07-offline-game-files.md). Only the hub inlining the game and a per-game origin
  with its own service worker play offline with a guarantee; the choice is
  [Q-024](../../questions.md#q-024-how-does-a-game-opened-once-play-offline), and K5's packet waits for it. By-product
  for K10 C3: WebKit refuses `fetch('./game.json')` under `connect-src 'self'` in an opaque-origin document, so the
  packet's fallback (the games origin instead of `'self'`) applies.
- **2026-12-13.** A `reviewer` at effort high read the plan, the stack ADRs and the code on `main` (read only; it
  could not run the checks). Verdict: the shape and the stack fit "robust, stable, fast to extend", every pinned
  version is a stable release; the skeleton is not end to end yet. The owner answered the summary: "ok đúng ý r đó,
  cứ tự quyết định các giả định tốt sạch rẻ ổn định và tự làm đi, nhìn chung là bạn đúng hướng r đó, khi nào stuck
  thì report cho tôi kèm toàn cảnh status bằng excalidraw". The master reads it as the owner's yes to ADR-0006's stack
  table, which that ADR marked `[A]`; the new working rules are in the
  [agent guide](../../guides/working-with-agents.md#day-to-day-calls). What changed:
  - **Done when:** the offline save reaching Postgres is an automated browser test in CI (K5b), and K9 installs the
    chart on a throwaway k3d cluster, runs the migration Job and the same test against it. A manual run alone no
    longer proves M0.
  - **K5 split** into K5a (hub, `MessagePort` session, saves on the device), K5b (sync and the end-to-end test) and K5c
    (offline game files and PWA install). The owner's §5.5 verdict says offline game files are decided before K5
    starts, so K5a's build waits for Q-024 (PR #13); its packet is written so its game loader fits any Q-024 option.
  - **T3 records:** the guide now says what the owner decided with I7 and V8: an accepted packet's Decisions table is
    a valid record, beside an ADR.
  - **Prod's Postgres** (found in the infra repo, `vinetic-spaces/infra` at `1175f31`): PostgreSQL 18.7 on a shared
    CloudNativePG cluster, role `tohe` limited to 10 connections, the API's pool at most 8. Dev ran 19.0, and after K8
    the API would open up to 14 connections. K8 and K11 pass on `postgres:18.7-trixie` (master, 2026-12-13: 125 API
    tests, uncached). The fix (dev on 18.7, Q-022 resolved, a connection budget) goes into K11's second round.
  - **Left for later, from the review:** the boundary check covers imports, not tables (a check on schema names, after
    K11); actions pinned by commit SHA (with K10, which edits the CI file); a turbo `test` input for the Compose file.
  - **K5a and K5b packets** written by a `builder` at effort high in 3 rounds: a draft, an alignment with K11's new
    client rules, then a `reviewer` at effort high's findings (3 high, 9 medium, all taken). The client hash the
    draft used to spot a lost answer (old B7) is gone: K11's server now answers a replayed push with `200`. Under the
    day-to-day rule, the packets need no owner read before their builds; their T3 points do: K5a's `MessagePort`
    session (H5), `save-timeout` (H9), the device schema (H10) and two `@types` packages (H1). K5b has none. K5a
    also waits for Q-024, K10 and K11.
  - Workers: `reviewer` high ×4 (plan and stack; K11 twice; the K5 packets), `scout` low ×1 (infra), `builder` medium
    ×1 (K10), `builder` high (K5 packets, 3 rounds; K11 rounds 2 and 3).

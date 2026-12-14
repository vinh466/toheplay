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
- **2026-12-07.** K6 built by `builder` at effort medium in 1 round, from `main`. The builder ran `pnpm verify`,
  showed both build checks failing on purpose (a page without a description fails `check-pages`; a manifest id that
  differs from its content entry fails the build) and, through Caddy, `GET /games/hello/` `200` with the `<h1>`;
  then `stack:reset`. The master re-ran `pnpm install --frozen-lockfile` and `pnpm verify` (18 tasks, site 29 tests;
  `check-pages` 2 pages pass; both pages ship 0 bytes of JavaScript). Versions (npm, 2026-12-07): astro 7.4.14,
  published 2026-12-01; the lockfile gains 160 packages, all under astro (among them `sharp` with prebuilt
  binaries), and passes the supply-chain policy. Choices inside S1–S5:
  - `apps/site/turbo.json` makes `games/*/game.json` an input of the site's build and tests, so a cached build
    cannot skip the id check.
  - `apps/site/biome.json` turns off `noUnusedVariables` and `noUnusedImports` for `.astro` files only: Biome lints
    an `.astro` file's frontmatter without its template, so every import the template uses looked unused. Both
    rules still apply to `.ts` files.
  - `ASTRO_TELEMETRY_DISABLED=1` in `dev` and `build`. The content checks also refuse a duplicate entry, an empty
    hook and how-to-play lines outside 1–3. The hello page copy is a placeholder `[A]`.
  - `astro check` is not used, so `.astro` files are not type-checked; it would need `@astrojs/check`, a new
    dependency. Deferred `[A]`: pages hold no logic, which lives in type-checked `.ts` files.
  - The "Chơi ngay" link is `/play/hello`; K5 serves that path.
- **2026-12-07.** Offline game files, before K5 (P1 §5.5 verdict). A `scout` at effort low found that the Service
  Workers spec gives a sandboxed frame without `allow-same-origin` no service worker; a `builder` at effort high ran a
  browser spike (Chromium 159, WebKit 27.2, Playwright 1.65.2, outside the repo) and wrote
  [the note](../../research/2026-12-07-offline-game-files.md). Only the hub inlining the game and a per-game origin
  with its own service worker play offline with a guarantee; the choice is
  [Q-024](../../questions.md#q-024-how-does-a-game-opened-once-play-offline), and K5's packet waits for it. By-product
  for K10 C3: WebKit refuses `fetch('./game.json')` under `connect-src 'self'` in an opaque-origin document, so the
  packet's fallback (the games origin instead of `'self'`) applies.
- **2026-12-07.** K8 built by `builder` at effort high in 1 round. The builder ran the full round: `pnpm verify` with
  the integration tests, `db:migrate` twice (the second applies nothing), and through Caddy create `201`, replay
  `200`, no `Origin` `403`, list `200`, list without a cookie `200 {profiles: []}`; the cookie is
  `__Host-tohe_dev; Max-Age=7776000; Path=/; HttpOnly; Secure; SameSite=Lax`; then `stack:reset`. The master re-ran
  `pnpm install --frozen-lockfile` and `pnpm verify` (15 tasks, 190 tests, api 77). Every M0 test of identity §10 maps
  to a named test. Versions (npm, 2026-12-07): pg-boss 12.41.0, rate-limiter-flexible 11.7.1. Decisions the master
  took inside the packet:
  - `@opentelemetry/api` 1.10.0 enters the lockfile as a **required peer of pg-boss** (its telemetry module imports
    it at load). It is transitive, not a direct dependency, so it is not a stop; it is a no-op without an SDK.
  - `TOHE_PLAYERS_ORIGIN` and `TOHE_TRUSTED_PROXY_HOPS` default to the dev values, so `migrate` runs without them; a
    wrong origin fails closed. K9's chart sets both explicitly.
  - The outbox stores one row per event and subscriber, so an event with no subscriber writes nothing. Accepted for
    M0: a later consumer (for example `audit`) receives events from when it subscribes.
  - Accepted deviations: tests live in `apps/api/test/` (K3's layout); schedules are stored by `migrate` with the
    queues; an application clock drives retention, the 24 h touch and the back-off; a new device row and its cookie
    commit before the profile transaction (§4.1 steps 3–4), so a `409` may carry `Set-Cookie`; lone surrogates in a
    name answer `400 invalid_name`; delete answers `204`.
  ADR-0004 guardrail 3: a `reviewer` at effort high reads the diff, then the owner.
- **2026-12-07.** K8 review and round 2. A `reviewer` at effort high read the round-1 diff against identity, the
  packet and ADR-0004: no critical or high finding. The `builder` (effort high, round 2) applied the medium and low
  findings; the master re-ran `pnpm install --frozen-lockfile` and `pnpm verify` (15 tasks, 198 tests, api 85, the
  integration tests included). Changes, and what they supersede in the round-1 entry above:
  - `createHttpApp` puts `Cache-Control: no-store` on every API answer and runs the CSRF and origin checks of
    identity §5.3 on every state-changing request, whatever router serves it, before the 16 KiB body limit. A later
    module cannot forget them.
  - The API now **refuses to start** without `TOHE_PLAYERS_ORIGIN` and `TOHE_TRUSTED_PROXY_HOPS` (no dev defaults);
    `migrate` still runs without them. `.env.example` carries the dev values.
  - `@opentelemetry/api` 1.10.0 is **declared** in `apps/api` and pinned in the catalog, instead of riding in as
    pg-boss's peer: the API loads it, so it is named where it is loaded. Same version, no new code in the lockfile.
  - Device-profile churn: `profile_churn:<device id>`, 30 per 24 h `[A]`, one point per create that adds a row or
    delete that removes one (identity §6). It caps create-delete loops that would refill the 3-profile limit.
  - Outbox: a handler that does not settle within 20 s `[A]` counts as a failed attempt; stopping waits at most
    5 s. Jobs stop within 7 s `[A]`, and the API stops both in parallel. `emit` takes the module's transaction type.
  - Authentication treats a device deleted under a live cookie as no device; IPv4-mapped IPv6 addresses written
    in hex are normalised before rate-limit keys are built; the OpenAPI document lists `400`, `429` and `503` and
    the UUID pattern on delete; identity §3.11 and §5.3 gained notes on events per subscriber and bookkeeping
    touches.
  Ordering: an event with no subscriber still writes nothing (round 1). The first delivery is K9, after K5 and so
  after K11, so `saves` subscribes to `identity.profile_deleted` before any profile exists outside dev.
  ADR-0004 guardrail 3: the owner reads the pull request and merges it.
- **2026-12-07.** Input to K5's packet, from the K8 review: a create without a device cookie makes the device row
  and its cookie (identity §4.1 step 3) before the profile transaction (step 4), so two such creates sent at once
  make two devices, and the browser keeps one cookie; the other profile sits on a device nobody holds until
  retention removes it. The hub sends its **first** state-changing request alone and waits for the cookie before
  any other.
- **2026-12-07.** K11 built by `builder` at effort high in 1 round, stacked on K8 (PR #14). The builder ran
  `pnpm verify` with the integration tests (28 new in `saves.int`, among them a concurrent push and delete that
  fails with the advisory lock removed), and through Caddy: create a profile `201`, push `hello` `200` (revision 1,
  data holding `\u0000` and a lone surrogate), push on base 1 `200` (revision 2), read back equal, stale base `409`,
  no `Origin` `403`, unknown game `404`, no cookie `404`, 2 MiB `413`; deleting the profile emptied its saves through
  the outbox; then `stack:reset`. The master re-ran `pnpm install --frozen-lockfile` and `pnpm verify` (15 tasks,
  238 tests, api 125). The lockfile gains only the workspace link to `@toheplay/contract`. Choices inside V1–V8:
  - A push runs the resolver, the known-game check and one point of the push limit before its body is parsed, so
    every admitted push costs a point whatever its outcome; a malformed profile id on a push answers `404`, on a
    read `400`.
  - A stored push answers `200`, the first one too. `TOHE_KNOWN_GAMES` is optional and empty by default (the API
    logs a warning); a malformed list stops `migrate` and the API. Reads do not check the list.
    `saves.deleted_profiles` is kept forever.
  - Dev now runs `pnpm build` once before `db:migrate`, because the API imports `@toheplay/contract`'s `dist/`;
    K9's API image must build the contract first.
  - The master added the `save_push` row to identity §6. The spec's open points stay in
    [save sync §8](../../architecture/contracts/save-sync.md) for K5's packet; none blocks M0.
  ADR-0004 guardrail 3: a `reviewer` at effort high reads the diff, then the owner.
- **2026-12-13.** K11 review round 2, and the API fitted to prod's PostgreSQL. A `reviewer` at effort high read the
  K11 diff (1 high, 3 medium, 5 low); a `builder` applied them, with the master's facts from the infra repository
  (`vinetic-spaces/infra` at `1175f31`). Changes:
  - **Save sync §7, rewritten (H1, M1, M2, L2).** A local record now has a `version`; a game session writes only over
    the `version` it saw, otherwise its save is set aside, so a save always carries the base of the session that made
    it. A pulled or taken server save is written by check-and-set in one IndexedDB transaction, and the hub restarts a
    running game with a new `init`. Pushes are spaced at least 20 s apart per profile and game `[A]` (one game uses
    at most half of the 60-per-10-minutes limit) and flushed when the page hides. After a `404` with the profile
    still listed, the app tries one push again at its next start or on a new game version `[A]`. The `409` rule
    follows the record's base, so a `409 {revision: null}` is never read as a lost device. One push in flight per
    profile and game across tabs, for example under a Web Lock `[A]`. The server is unchanged.
  - **Save sync §3.1 and §6 (L1, L3).** A footnote on the order table: hono 4.13's `bodyLimit` reads a chunked body
    up to the cap before the resolver runs, so a body over the cap is refused before any rate point on both paths,
    but a stranger can make the server buffer 1 MiB + 4 KiB. The reviewer's premise (the limit hits at validation)
    did not hold; the tests pin what the code does. §6 says how an operator re-delivers a given-up outbox row
    (`failed_at = null` and `attempts = 0`).
  - **Settings (M2, L4).** The API refuses to start without at least one game in `TOHE_KNOWN_GAMES`; `migrate` reads
    only `DATABASE_URL` and `LOG_LEVEL`. K9's chart must set the list.
  - **Tests (M3).** Check order: a stranger or an unknown game gets `404` before the body is parsed (with
    `Content-Length`, before it is read); a body over the cap gets `413` from anyone, on both paths, without a rate
    point; the `503` of the push limit; a malformed profile id (`400` read, `404` push); other routes keep 16 KiB.
  - **PostgreSQL (B1, B2).** Dev and tests run `postgres:18.7-trixie`, prod's version on Debian; Q-022 is resolved by
    fact.
  - **Connection budget (B3).** Prod's role `tohe` has 10 connections: 8 for the API, 2 for a migration. The API's
    Kysely pool is 4 `[A]` beside pg-boss's 4, with a 10 s `statement_timeout` `[A]` and a 30 s idle timeout;
    `migrate` uses 1 `[A]` and pg-boss's install 1 `[A]`, no statement timeout. A unit test checks the sums; an
    integration test runs both against a role limited to its share.
  - **A deadlock the small pool found.** Creating or deleting a profile held its transaction's connection while the
    churn limiter asked the pool for a second; ten concurrent creates on a pool of 4 timed out. The limiter now runs
    on the caller's transaction, and a refused delete rolls back. Identity code: for the reviewer's eye
    (ADR-0004 guardrail 3).
  - **Round 3** (the master's decisions on a second `reviewer` pass at effort high):
    - The per-transaction limiter no longer arms rate-limiter-flexible's 5-minute clean-up timer, which leaked one
      re-arming timer per profile create or delete; only the shared limiter cleans up. A unit test counts the timers.
    - **Idempotent push.** A push whose data equals the stored data answers `200` with the current revision, whatever
      its base, stores nothing and takes a point. "Equal" is the stored text, byte for byte: whitespace never counts,
      key order does `[A]`. This closes save sync §8's lost-answer question; the app retries an unanswered push with
      the same body first `[A]`.
    - A push without `Content-Length` (or with `Transfer-Encoding`) answers `411 length_required` before any byte is
      read, so no stranger can make the server buffer 1 MiB. Other routes still accept chunked bodies up to 16 KiB.
    - One game session per profile and game across tabs, under the Web Lock `tohe-session:<profileId>:<gameId>`; a
      second tab shows a short line `[A]` (K5a). Pushes run under `tohe-push:<profileId>:<gameId>` `[A]`, rule 8's
      `GET` and write included. The newest 3 set-aside saves per profile and game are kept `[A]`. A flush uses
      `keepalive` only when every in-flight keepalive body fits in 64 KiB.
    - A statement cancelled by the 10 s `statement_timeout` (SQLSTATE `57014`) answers `503 unavailable` on any route.
    - Overview: K9 deploys the one API replica with `strategy: Recreate` (a rolling update would hold 8 + 8).
    - Q-022 is back to `open`, with the answer found by fact; only the owner resolves a question. The default until
      then is prod's 18.7.
    - Tests: the connection-budget test also fails on any warning or error logged by the pools or pg-boss; the
      saves tests' own connections come from a pool apart from the API's 4.
- **2026-12-13.** The owner, in chat, on the master's list of decisions: "D1 ok" (K8, PR #14: merge as built) and
  "D2 yes" (K11, PR #17: merge, and Q-022 resolved with prod's PostgreSQL 18.7). The master squash-merged #14
  (`4ec149a`), then merged `main` into K11 with no change to K11's tree (`main` equalled K8's last head, which K11
  holds), and merges #17 once CI is green. K8 and K11 are done.
- **2026-12-13.** K10 built by `builder` at effort medium in 1 round, from the accepted packet (C1–C5).
  `packages/game-kit` holds the production headers of game files (`src/headers.ts`, one source for K9), a static
  server, a fake hub, the seven game checks and three browser probes, and a self-test that runs four copies of
  `games/hello` (intact, inline script, outside request, wrong `hello`) and asserts each fails exactly its checks. The
  master re-ran `pnpm verify` (18 tasks), the suite in Chromium (11 passed, 5 s) and the self-test in Chromium.
  - **WebKit did not launch on the owner's machine:** three system libraries are missing, and the packet forbids
    `sudo`. Every WebKit statement is proven only by CI's `conformance` job; if CI's WebKit disagrees with the
    contract, that is a stop for the owner.
  - **Probe facts (Chromium 159):** a transferred `MessagePort` works across the sandbox, and after the frame navigates
    itself the new document neither sends nor receives on it (Q-023 option 1 holds); the hub's end gets no `close`
    event, so K5a cannot rely on one (its packet ends the session on a second `load`). CORS with `*` and `Origin:
    null` behave as §6.3 says. `'self'` in the game's CSP works in Chromium, so the C3 fallback was not needed there.
  - Choices inside the packet `[A]`: more Mulberry32 vectors (5 seeds × 5 values, plus a check against the published
    closure form), a `--tap <id>=<selector>` option so the kit can make a game save, pause checked by "a paused game
    does not save", probes run once per browser, desktop browser profiles. Workers start only from `blob:` URLs in an
    opaque-origin frame (a one-off check); contract §11 now says so, and C5's header is unchanged.
  - The lockfile gains Playwright 1.65.2 only. A local `pnpm install` added `@pnpm/exe` entries again, also with Node
    26's own `pnpm`; the master removed them by hand (see [lessons](../../lessons.md)).
  - **CI, 2026-12-13:** the first two runs failed the self-test. Two test faults, not contract faults: the round-trip
    check read its record before every save was answered (a race a slow runner showed), and it counted a broken
    fixture's own errors when starting from a save (WebKit reports them where Chromium does not). The master fixed
    both (the check now counts only errors new with a save; the self-test prints the whole unexpected error). Run
    49073577905 is green, and **WebKit 27.2 agrees with Chromium** on every probe: the `MessagePort` binding, CORS
    with `Origin: null`, `#hub=`, and the Mulberry32 vectors (recorded in Q-023 and the contract).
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
- **2026-12-13.** The owner, in chat, on the same list of decisions: "D4 ok" (K10, PR #16: merge) and "D5 yes"
  (this plan, PR #18: merge; K5a's T3 points H1, H5, H9 and H10 accepted as the packet writes them; the master's
  reading of the owner's working rule in the agent guide confirmed). On D3 (Q-024) the owner asked for a fuller
  explanation first, so Q-024 stays open. The master merged `main` into #13 and #16, re-ran `pnpm verify`, watched CI
  to green, and squash-merged both (`f9ff0b2`, `05c7a98`). K5a now waits on Q-024, and on the owner accepting
  `save-sync.md` (still `proposed`; its packet K11 V7 asks for it).
- **2026-12-13.** The owner, in chat, on the same list of decisions: "D6 yes" (K6, PR #15: merge). The master
  merged `main` into K6 (the lockfile rebuilt from `main`'s with `astro` added, the K6 and K10 sections of the
  development guide side by side), re-ran `pnpm verify`, and merges #15 once CI is green. K6 is done.
- **2026-12-13.** The owner's decisions after the M0 overview (Excalidraw), in chat, word for word: "D3 phương án 3
  chung domain, mời mã ở API, D9 yes"; then "với nhu cầu mới là app private nội bộ chia sẻ bạn bè thôi, nên thiết kế
  lại auth flow cho gọn và bỏ bớt các dư thừa" (the full message is quoted in ADR-0009); then, on the master's
  proposal, "ok chốt , sửa sạch tài liệu, thiết kế kế hoạch, theo các giả định ổn định tiến hành triển đi". Recorded
  as [ADR-0008](../../decisions/0008-one-origin-per-game.md) (one origin per game, under the players' domain; Q-024)
  and [ADR-0009](../../decisions/0009-private-app-for-friends.md) (a private app for friends; Q-004, Q-011–Q-015,
  Q-017–Q-019 and Q-021). The master's assumptions the owner accepted with "ok chốt": passkeys as the optional account,
  after M0; usernames of 3–20 characters from `a-z 0-9 _ .`, not renamable at MVP; invite codes issued only by the
  owner, single use, valid 7 days; a short privacy notice.
  - **Plan.** K5a is next, on ADR-0008's column of its game-frame seam; its H10 (the device's data) holds one profile
    (ADR-0009). New packets: K8b (the identity module reworked to ADR-0009; it waits for the owner to read the
    rewritten identity spec, ADR-0004 guardrail 1) and K6b (the closed site). K5b depends on K8b. K9 routes
    `*.games.<domain>` by host and sends `X-Robots-Tag: noindex`; the infra team provides wildcard DNS and a wildcard
    certificate before K9.
  - **Lockfile queue:** K5a first. K6b and K8b change no dependencies `[A]`.
  - **Data.** A `scout` at effort low listed what the code on `main` stores; the master checked the IP line in
    `apps/api/src/platform/client-ip.ts`. The client IP is stored in plain text as a rate-limiter key for about an
    hour. ADR-0009 drops every limit keyed on IP, so K8b removes it.
  - `save-sync.md` is accepted ("D9 yes"); K5a no longer waits on it.
  - **The docs change behind this.** Two `builder`s at effort high, in parallel on separate files: one rewrote the
    identity spec to ADR-0009 (1127 → 591 lines; every rule tagged K8, K8b or after M0), accepted `save-sync.md`,
    wrote packet K8b and revised K5b (the entry flow at `/play/join`); the other applied ADR-0008 to the Game Contract
    (§6 rewritten; K10's evidence under the opaque origin kept and marked **Re-proof (K5a)**), the overview and K5a
    (option 3 only, a host per game in dev and tests, the kit's cookie and storage checks as H19). The master wrote
    ADR-0008, ADR-0009, the questions, the plan, packet K6b and the vision edits, and set a game `id` to at most 63
    characters (one DNS label).
  - **Accepted for M0 `[A]`:** a profile may now be on several devices (a link code adds a device). Save sync lets the
    device that pushes last win (save-sync §8): rare when a player takes turns between devices, since the hub pulls
    before play. A choice or a merge needs a protocol change after M0.
  - **Inputs for K9:** `TOHE_TRUSTED_PROXY_HOPS` goes with K8b; `TOHE_IDENTITY_CODE_KEY` is a new Secret; the edge's
    access logs should keep neither client IPs nor `/play/join` query strings `[A]` (the infra team's logs).
  - **Review.** A `reviewer` at effort high read the whole change: no critical finding, 4 high, 7 medium, 11 low. The
    master took every one. The main ones: limits take a point before the code check and give it back on success
    (concurrency); `signout` also deletes live link codes; codes travel in the URL fragment (`/play/join#invite=…`) and
    a replay needs a nonce sent only in the body; ADR-0009 names the denial-of-entry risk and the owner's `limits
    reset`; an invite on a device that holds a profile asks before it switches; the owner's commands run by `kubectl
    exec -it`, never as a Job; the privacy notice claims only what the code proves until K9 proves the edge's logs;
    K6b leaves the dev stack to K5a; ADR-0009 also supersedes ADR-0004 in part.
  - **Workers:** `scout` at effort low, 1 round (data inventory); `builder` at effort high ×2, 1 round each plus 1
    round of review fixes for the identity builder; `reviewer` at effort high, 1 round.

## 2026-12-13: the privacy notice moves to the end

- The owner, in chat: "gỡ bỏ  privacy notice ,.. hiện tại, chugns ta sẽ làm nó cuối cùng để tránh phân tâm, chỉ note ở docs thôi"
  (remove the privacy notice for now; we will do it last, to avoid distraction; only note it in the docs).
- The notice leaves K6b and M0's scope. It now sits under the plan's "Out", with the proof that the edge keeps no
  client IP in its logs, which K9 no longer carries. Changed with it: ADR-0009 decision 1 and its consequences (not
  merged yet, so amended in place), the overview, K6b (C5 kept as a number only), K8b B10 and K5b B13.
- A first draft of the notice, which K6b's builder wrote from the identity spec, stays in the history of PR #20
  (commit `cc4e2fd`, `apps/site/src/pages/privacy/index.astro`) for the day it comes back.

## 2026-12-13: K6b, the closed site

- A `builder` at effort medium, 1 round, built [K6b](packets/k6b-closed-site.md) in its own worktree, with a
  privacy notice page. The master reviewed the patch, re-ran `pnpm verify` and rewrote the guide's "Site" section.
  When the owner moved the notice to the end, the master removed the `/privacy/` page and its link.
- `@toheplay/contract` is now an unused dependency of `apps/site`, left in place so K6b changes no lockfile (C8);
  a later change with a lockfile turn removes it.
- Not run: the dev-stack check of `/` and `/games/hello/`, which waits until K5a, which changes the stack, merges.
## 2026-12-13: K5a, the Play hub

- A `builder` at effort high built [K5a](packets/k5a-play-hub.md) in its own worktree, in 2 rounds: the build, then
  the review fixes and a WebKit failure. A `reviewer` at effort high read the diff: no critical or high finding, 3
  medium, 9 low, all taken.
- **A bug that only WebKit showed.** Dexie 4's `liveQuery` shows a write to watchers in the same tab before it
  commits, and the session learned the new version only after the write, so it took its own save for a change by
  another tab and restarted the game, which saved again. Rule 2 now tells the session before the write, with rollback
  on abort; unit tests reproduce the order.
- The master fixed one flaky E2E test (the handshake timeout, on an installed clock that ran with real time) and
  re-ran the checks locally in Chromium. CI run 49099627164 passed every job, Chromium and WebKit; the contract's
  **Re-proof (K5a)** places record it.
- New question for the owner: [Q-025](../../questions.md#q-025-is-the-origin-private-file-system-storage-a-game-may-use)
  (the origin private file system). Until it is answered, the kit reports it as a fact.
- `/play/hello` ships about 142 KB of JavaScript, gzip (React, React Router, Dexie, `zod/mini`). Measured only.
- **Q-025 resolved** the same day. The owner, in chat: "ok merge cả 3 đi, Q-025 cấm OPFS" (ok, merge all 3;
  Q-025: forbid OPFS). Contract §11 names the origin private file system; the kit fails any call to
  `navigator.storage.getDirectory()`, and a self-test fixture (`opfs`) proves it. The master made the change in
  PR #21 before the merge.

## 2026-12-13: K8b, identity for a private app

- The owner read the rewritten identity spec before K8b's code (ADR-0004 guardrail 1), and chose "Đã đọc, build K8b"
  (read it; build K8b).
- A `builder` at effort high built [K8b](packets/k8b-identity-private.md) in its own worktree. The master applied
  the patch and re-ran `pnpm verify` (API: 26 test files, 168 tests; the boundary check; `openapi.json` current) and
  the grep for client addresses (nothing). The builder's dev-stack run, through Caddy: an invite from the owner's
  command (under a terminal only) redeemed with `201` and a `__Host-tohe_dev` cookie; the same code with another nonce
  `400`; a link code redeemed from a second cookie jar `200`; a request without `Origin` `403`; no code or cookie in
  the API's log.
- Inputs for later packets:
  - K5b B11 takes invites and link codes from `createOwnerCommands`, not the command line, which prints a code only
    to a terminal.
  - The owner's command, run in the API pod, holds one database connection beside the API's 8 (K9's connection
    budget).
  - `pnpm conformance` writes a fixed folder under the system temp directory, which parallel worktrees share; a run
    beside another needs its own `TMPDIR`.
- **K8b review.** A `reviewer` at effort high: no critical or high finding; 1 medium (a race in which `signout` could
  lose to a new link code), 5 low (a lock order that could deadlock, one live code per issuer under concurrency, the
  fixed dev key accepted outside `localhost`, the spec's clock wording, untested double submits) and nits, all taken.
  For K9: the API image builds from a clean tree, since `tsc` leaves files of deleted sources in `apps/api/dist/`.

## 2026-12-13: K5c, offline game files and an installable hub

- The owner made the offline check required for every game (O7, T3): "Bắt buộc" (required).
- A `builder` at effort high built [K5c](packets/k5c-offline.md) in 2 rounds (the build; the review fixes). A
  `reviewer` at effort high: no critical or high finding; 4 medium and 8 low, all taken. The main ones:
  - a game whose entry sits in a subfolder registered its worker at the wrong place; the SDK now finds `/<version>/`
    from the entry's depth;
  - the self-test did not prove the offline half of the new check: a worker that answers nothing passed in Chromium
    through the HTTP cache. The check now requires every file of the game's folder, offline, to come from its
    service worker, and a `pass-through-worker` fixture proves it fails;
  - an old hub build keeps running until every `/play/` page closes: an open item for K5b and K9 (`play.md`).
- The master re-ran `pnpm verify`, `pnpm conformance` and `pnpm e2e` in Chromium and WebKit. One conformance run
  failed once with `net::ERR_NETWORK_CHANGED` while a parallel run created Docker networks; two re-runs passed.
- `hello`'s worker stores 4 files, 40 KB. The measurement on a real iPhone waits for K9.

## 2026-12-14: the rest of M0, decided

The owner answered the master's five points in chat, then "ok đủ để bạn cook r nhé, cư tiếp tục giả định hiệu quả và
làm end-to-end đi, khi nào kẹt thì report cho tôi tiếp" (that is enough to go on; keep making effective assumptions
and work end to end; report when stuck):

- **Old hubs:** "không cân quan tâm hub cữ, giả định luôn là user sẽ vao từ đâu và cài PWA từ đầu" (do not care about
  old hubs; assume players always come in and install the PWA from the start). No N−1 rule and no "too old" screen;
  [play.md](../../architecture/play.md#offline) says what happens. This closes K5c's open item.
- **K9 splits** where the split is worth it and lasts: "cứ tach nêu bạn thây chung đáng, ổn định dài lâu". K9a is the
  images and the chart, K9b the proof on a k3d cluster and the publishing. K9a needs no K5b, so the two run at once.
  "K9" in older entries and docs means both.
- **P1** is triaged again for ADR-0009, lean: "rà lại đi, nhunng theo huớng mơi hiệu quả tinh gọn nhé, lam saạch luôn"
  (triage it again, but in the new direction, effective and lean; clean it up).
- **The first invite** waits for two real games: "khi có Ghep Khôi Chạm Ghép" (when there are Ghép Khối and Chạm Ghép).
- **No UAT** ([Q-003](../../questions.md#q-003-is-there-a-uat-stage)): "không cần, từ test local đây prod cho tôi dùng
  luôn" (not needed; from the local tests push to prod for me to use straight away).

## 2026-12-14: K5b, sync and the entry flow

- A `builder` at effort high built [K5b](packets/k5b-play-sync.md) in its own worktree, in one round (a first launch
  was blocked by worktree isolation before any change). The master applied the diff on `main`, re-ran every check
  without the cache (biome, boundaries, typecheck, test, build: 27 tasks; play 147 tests, api-client 24) and
  `pnpm e2e` in Chromium (18 passed, B11's five included). WebKit is CI's.
- `packages/api-client`: types generated from `openapi.json` by our own generator (no new dependency), checked in,
  with a staleness test that fails when the document changes.
- Deviations the master accepted `[A]`: K5a's `writeSave` keeps the sync fields of a record (`...current`), or every
  save would erase the spacing and the same-body retry; B11 reads IndexedDB directly so it runs against a production
  build (K9b); every E2E test joins first, so `pnpm e2e` needs Docker; the "server has no save" flag of rule 8 lives
  in memory (a reload costs at most one extra `409`); the E2E harness imports the API's test support and the owner's
  commands from `@toheplay/api` through a workspace link.
- The master added `RESERVED_GAME_IDS` (`join`, `me`, `assets`, `icons`): the hub's own paths under `/play/`, which
  the build now refuses as game ids (an open point of the builder's report).
- Open, for later: save sync §8 (one `404` for three causes) costs one push and one `getMe` per start for a game the
  server does not know; `/play/me` shows the avatar id as text (placeholder copy).
- **K5b review.** A `reviewer` at effort high read the diff: no critical or high finding; 2 medium (an invite retried
  after a lost answer on a device holding a profile sent another profile id, so the code was spent; the redemption
  was not the only request in flight, so a late cookie of the old profile could win) and 6 low, all taken by the
  builder in a second round. `tohe-sync` is now held shared by every request of the engine and exclusive by a
  redemption.
- CI's first run failed three tests in WebKit only: Playwright's `page.route` does not see requests that pass through
  the hub's service worker in WebKit. The three tests that cut the API now run with service workers blocked; no
  assertion changed. The master re-ran every check without the cache (play 165 tests) and Chromium E2E (18 passed).

## 2026-12-14: K9a, images and the chart

- A `reviewer` at effort high read [the packet](packets/k9a-images-chart.md) before the build: no critical finding;
  4 high (the API listening on `127.0.0.1` only, `pnpm deploy`, Caddy under dropped capabilities, a missing asset
  cached a year as HTML), 8 medium and 9 low, all taken. A `builder` at effort high built it in one round.
- The builder's checks: `pnpm verify`; the three images from an export of the tree (api 90 MB, games 87 MB, web 43 MB
  compressed); `helm lint --strict` and `helm template`, which fails without `knownGames`, either Secret name, a
  bare host or a URL holding a password; `pnpm smoke`, 41 checks with every container read-only, non-root and without
  capabilities, `migrate` twice, the owner's command, all against a role limited to 10 connections. The master
  checked the diff and relies on CI's new `delivery` workflow for the images and the smoke test.
- Choices the master accepted `[A]`: the games server answers `GET /healthz` on a host that names no game, for the
  probe; a nested `deploy/helm/biome.json` keeps Biome off Helm templates; images default to
  `ghcr.io/vinh466/toheplay-{api,web,games}`; `enableServiceLinks: false`, or Kubernetes would set `TOHE_API_PORT`
  from a Service named `tohe-api`.
- What the infra team must provide is in `deploy/helm/toheplay/README.md`: one Secret (`postgres-password`,
  `identity-code-key`), a pull secret, DNS and an edge certificate for `*.games.<host>` (Universal SSL does not cover
  it), Cloudflare's script injection off. The owner's answers on the games host, replacing v1 and who changes the
  infra repository are open (chat, 2026-12-14).

## 2026-12-14: K9b, the chart on a cluster, and publishing

- A `builder` at effort high built [K9b](packets/k9b-cluster-proof.md) in one round. `pnpm cluster`
  (`deploy/cluster/run.sh`) passed locally in 189 s: k3d v5.9.0 (k3s v1.35.5-k3s1), kubectl v1.35.5 and Helm v4.2.3
  fetched and checked by SHA-256 into the run's own folder; the release's packaged chart installed with
  `helm install --wait` and NetworkPolicy on; the migration Job's log streamed (3 migrations, 2 job queues); the query
  on `identity.kysely_migration` and `saves.kysely_migration` showed the 3 applied; `GET /api/health/ready` answered
  `200` through k3s's Traefik; and the E2E suite passed in Chromium against `https://toheplay.localhost`, 6 tests
  (sync's five and the CSP test), in 7.7 s. The cluster was deleted at the end. CI's `cluster` job is the master's to
  watch.
- **Reaching the cluster on port 443:** Chromium's `--host-resolver-rules="MAP toheplay.localhost:443 127.0.0.1:<port>,
  MAP *.games.toheplay.localhost:443 127.0.0.1:<port>"` works for `.localhost` names (Chromium of Playwright 1.65.2,
  run above): the pages keep the default port, so the API's origin check and the games' `frame-ancestors` hold.
- **The players' host's CSP** (`web.Caddyfile`, every answer, errors included): `default-src 'self'; script-src
  'self'; style-src 'self'; img-src 'self' data:; font-src 'self'; connect-src 'self'; frame-src
  https://*.games.<host>; worker-src 'self'; manifest-src 'self'; object-src 'none'; base-uri 'none'; form-action
  'self'; frame-ancestors 'none'`. No directive beyond the packet's was needed; the site's global style is now a file
  (`inlineStylesheets: 'never'`). Every E2E test fails on a `securitypolicyviolation` event, in any frame.
- **Versioning (ADR-0005 left it to this packet):** a release is `<x.y.z>-g<sha7>`, `x.y.z` from `Chart.yaml`'s
  `version`, for the chart's `version` and `appVersion` and the images' tag (plus `sha-<sha7>`), as the infra
  repository's bump contract pins charts. A tag `v<x.y.z>` on a commit of `main` publishes, after `cluster` passes in
  the same run, the images that job tested and the chart to `oci://ghcr.io/vinh466/charts`; every pull request runs
  the dry run (`deploy/release.sh`). The chart's README, "Releasing", is the procedure.
- Docker's containerd image store saves an image as an index with attestations, which `k3d image import` took without
  error but the cluster did not find (`ImagePullBackOff` against ghcr.io on the first local run); the script now saves
  one `linux/amd64` archive and checks each image is in the cluster's containerd before installing.
- The master added unit tests for the deployed mode's guards (`refuseNonLocal`, `deployedChromiumArgs`), re-ran every
  check without the cache and the in-process Chromium E2E (18 passed, the CSP test skipped in-process). Accepted
  `[A]`: `frame-src` takes Caddy's request host; a forged `Host` only changes the forger's own answer, and the Ingress
  routes the exact players' host only.
- CI on PR #29 (run 49278326266): `cluster` passed on GitHub's runner in 2 min 33 s: the migrations applied, `200`
  from readiness through the Ingress, the offline save of test (1) in the cluster's Postgres, 6 E2E tests passed, the
  cluster deleted; `publish-dry-run` passed and `publish` skipped (no tag). With #26 to #29 merged, every point of
  M0's "Done when" is proven in CI, so M0 is done. Prod is not part of M0: switching prod from v1 waits on the owner
  (the games host's certificate, replacing v1 in namespace `tohe`, the infra repository's change).

## 2026-12-14: merged, and the way to prod

The owner, in chat, on the master's four questions:

- "bạn merge đi và làm tiếp" (you merge, and carry on). The master squash-merged #26, #27, #28 and #29 in order,
  resolving the docs conflicts (both log entries kept); #29 was stacked, and its tree before the merge equalled main's
  plus K9b's 23 files.
- "ta dùng subdomain 1 cấp thôi, kiểm tra và kế hoạch lại cho việc này sạch từ đầu giúp tôi nhé" (one-level subdomains
  only; check and re-plan it cleanly from the start): [ADR-0010](../../decisions/0010-first-level-game-hosts.md),
  games at `game-<id>.<players' host>`.
- "dùng lại DB nhưng schema mới hoàn toàn nhé" (reuse the database, with entirely new schemas). A `scout` found that
  v1 uses 13 schemas in database `tohe`, `identity` among them, so the rebuild's `identity` would have collided:
  [ADR-0011](../../decisions/0011-schemas-under-one-prefix.md), every schema under `tohe_`.
- "bạn tự làm đi" (do it yourself), on changing the infra repository. Facts found the same day (`vinetic-spaces/infra`
  at `231c654`): a merge to `master` is the deploy (Argo CD); secrets come only from Infisical; DNS is by hand in
  Cloudflare; `tohe` has no image pull secret and v1's images and chart are public `[A]`. This machine has no
  Infisical CLI and no Cloudflare token.
- Packet [K9c](packets/k9c-hosts-and-schemas.md) builds ADR-0010 and ADR-0011 before the first deploy.

## 2026-12-14: K9c, game hosts one level down and prefixed schemas

- Built by a `builder` at high effort, one round; reviewed by the master. Every check of the packet passed, the
  cluster check included: the Job made only `tohe_identity`, `tohe_pgboss` and `tohe_saves`, `public` stayed empty,
  `game-hello.<host>` answered `200` through the Ingress and an unlisted `game-nope.<host>` the edge's `404`.
- Accepted deviations:
  1. Only schemas carry the prefix: modules, events (`identity.profile_deleted`) and queues keep their names. The
     outbox and the migration runner take a module's name and call `schemaName()` themselves, so no caller can
     forget the prefix.
  2. `GAME_HOST_PREFIX` (`'game-'`) is exported by `@toheplay/contract`, beside `MAX_ID_LENGTH`; no schema field,
     route or OpenAPI document changed.
  3. The `web` image starts through `web-start.sh`, which refuses a missing `TOHE_GAME_ORIGINS` or anything but https
     origins in it: Caddy cannot require an environment variable by itself.
- The master fixed two comments of `.env.example` that still named the old host shape.
- Review (`reviewer`, high): no critical or high finding; schemas, pg-boss, the rate limiter and the outbox verified
  to stay under `tohe_`. Fixed: the guard (`schemas.int.test.ts`) now starts from a database that holds the earlier
  app's `identity` schema and `public."__EFMigrationsHistory"`, and proves `migrate` leaves both as they were; the
  chart README names the one-time connection squeeze of the switch from v1 and the games' `tls` list that must follow
  `knownGames`; `config.ts`'s message names `MAX_ID_LENGTH`; the M0 goal names the new host shape; ADR-0011 names v1's
  repository as GitHub does. Left: a check that `knownGames` lists every built game, for when a second game arrives.
- PR #30's CI showed two racy sync E2E tests, one per run, both in the tests' own steps: (2) checked the server for no
  row after letting the API answer again, when the reloaded page may already retry; (3) deleted the device's record
  while a hub page could still write it. (2) now checks before the API answers; (3) repeats the delete until it holds
  (a first try on a static file failed the cluster check: Chromium's image viewer uses an inline style, which the
  players' host's CSP reports). Under a loaded machine a third showed: (5) asserted that C's unpushed save never
  reached the server, but leaving the game's page flushes it with a keepalive request (rule 5), which page.route
  cannot stop once the page unloads; it now asserts what matters, that C's save never becomes A's.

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
- **2026-12-07.** The owner handed the master the day-to-day calls: "ok giờ bạn tự làm việc, chốt các giả định an
  toàn mang tính hiệu quả và nâng cấp lẫn ổn định, đến các quyết định chặn thì báo tôi, làm đi". T3 decisions and
  packet reads stay with the owner (working-with-agents guide); the master settles what sits inside an accepted
  packet. Packets written for the owner:
  - **K8** (T3): device profiles as the identity spec marks [M0], plus the outbox and jobs that K3 left out but the
    spec assumes (identity §3.11 says K3 provides the outbox `[A]`). Decisions I1–I5.
  - **K11** (T3, new): saves were in K8's row, but no document specifies the server side of saves, so they get their
    own packet and the first save-sync spec. Decisions V1–V6. K5 now depends on K11.
  - **K10** (T2): the conformance kit and the one source of the game files' production headers. Decisions C1–C4.

  Proposed lockfile queue: K3 (building), then K10 or K6, whichever the owner accepts first, then K8. K11 adds no
  dependency, so it may run once K8 is merged.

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

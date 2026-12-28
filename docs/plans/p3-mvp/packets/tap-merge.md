# Packet tap-merge: Chạm Ghép, the rules and Vô Tận

- **Milestone:** M5 of the [P3 plan](../plan.md); REQ-GAMES-002, REQ-GAMES-011, REQ-GAMES-012; the gate REQ-GAMES-005.
- **Tier:** T2: a new game on the contract as it is, with no new dependency.
- **Worker:** the master builds; a `reviewer` at effort high reads the change.
- **Depends on:** [local-loop](local-loop.md).
- **Asked:** the owner, 2026-12-27, in chat: "ta chi port game chạm ghép thôi nhé".

## Goal

The first real game on the shelf: v1's Chạm Ghép 0.9.1, its classic endless mode, whole and pleasant on a phone, on the
canvas kit in place of Phaser. The other two modes and the collection follow in
[tap-merge-modes](tap-merge-modes.md).

## Read first

[The port research](../../../research/2026-12-19-v1-port.md) §1, §2 and §4;
[the Game Contract](../../../architecture/contracts/game-contract.md) §8, §9 and §11;
[the look](../../../architecture/look.md); [game-ui](game-ui.md); [hello](../../../product/games/hello.md); v1's
`games/tap-merge/SPEC.md` and `src/` (`vinh466/tohe-play`, archived; the game last changed at `3193b16`).

## Decisions

| # | Point | Proposal `[A]` |
| --- | --- | --- |
| T1 | In this packet | The board, merging, the rising floor, new blocks, the shuffle and scoring; Vô Tận with its HUD, goal line, how-to, end card and "Chơi tiếp"; the five block colour presets; sound, haptics and effects in v1's tiers. |
| T2 | The rules | v1's `logic.ts` (482 lines, no imports) moves to `games/tap-merge/rules` nearly as it is, on `@toheplay/rules`' generator. The constants stay v1's, and v1's tests come with it. |
| T3 | Property tests | v1 used `fast-check`, a new dependency here (T3). The spec's invariants run on games played at random from seeds instead. |
| T4 | The view | Written new on `@toheplay/game-ui/canvas`. No Phaser ([Q-026](../../../questions.md#q-026-does-phaser-4-enter-the-catalog-for-the-ports)). |
| T5 | The menus | A thin DOM layer that talks to the rules and the board through one interface. M8 redesigns the flow around games, so no shared menu package yet. |
| T6 | The save | A format of its own, with its version inside; v1's saves are not read (owner, 2026-12-19: "bỏ luôn, là phát triển từ đầu"). It leaves room for the modes. |
| T7 | Long scores | A long game passes 10 million points. If a full score does not fit the HUD at 360 px, `game-ui` gets v1's short form. |
| T8 | Left out | Ranked runs and boards (NEXT), share links, telemetry (M7), v1's Menu button (the hub's bar is the way back). |
| T9 | Where it is known | `tap-merge` joins `hello` in the known games of `.env.example`, the E2E harness and the chart's test values. |

## Paths you may change

`games/tap-merge` (new), `docs/product/games/tap-merge.md` (new), `packages/game-ui` (T7, and what the port proves
missing), `packages/ui` and the look's table (the pairs of `contrast.ts` its
screens use), `.env.example`, `apps/play/e2e`, `deploy/` (T9's
values only), `scripts/conformance.ts` (the block the kit taps), `pnpm-lock.yaml`, this packet, the plan's log.

## Done when

- `docs/product/games/tap-merge.md` is written from v1's spec and matches the game.
- v1's rule tests pass on the port, and 1 000 seeded games keep every invariant.
- The game passes conformance in Chromium and WebKit, and an E2E test plays it from the shelf, offline, and back with the
  save synced.
- Every block colour keeps 4.5:1 for its number, in light and dark.
- Its JavaScript, its largest save and its frame time (CPU slowed 6 times, as the research did) are measured and logged.
- `pnpm verify`, `pnpm conformance` and `pnpm e2e` pass, and the pictures of its screens are in the pull request.

## Report

What was kept, changed and dropped from v1; what `game-ui` lacked; the measurements; what the owner should try by hand.

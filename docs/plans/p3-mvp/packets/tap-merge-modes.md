# Packet tap-merge-modes: Hành Trình, Mỗi Ngày and Sổ Tay Khối

- **Milestone:** M5 of the [P3 plan](../plan.md); REQ-GAMES-002, REQ-GAMES-010, REQ-GAMES-011.
- **Tier:** T2.
- **Worker:** the master builds; a `reviewer` at effort high reads the change.
- **Depends on:** [tap-merge](tap-merge.md).

## Goal

The port is whole: the 24 levels, the daily board and the collection of v1's 0.9.1, on the rules and the view that
[tap-merge](tap-merge.md) built.

## Read first

v1's `games/tap-merge/SPEC.md` ("Hành Trình", "Mỗi Ngày", "Sổ Tay Khối", "Screens") and `src/content/`, `src/modes.ts`,
`src/date.ts`; [Q-002](../../../questions.md#q-002-are-daily-streaks-allowed).

## Decisions

| # | Point | Proposal `[A]` |
| --- | --- | --- |
| D1 | Content | The levels (`levels.data.ts`), the 20 cards and the 11 badges come over as data. A test replays every level's snapshot on the ported rules, so a changed rule cannot break a level unseen. |
| D2 | The day | The player's local date, as v1. Days are counted, never in a row; a missed day takes nothing away (REQ-GAMES-010). |
| D3 | The save | One save for all modes, in the format tap-merge left room for. Changing mode never loses another mode's run. |
| D4 | The screens | Rebuilt thin, as tap-merge T5: they are the part M8 is most likely to change. Card facts and strings follow the look's voice. |
| D5 | Rewards | Recognition only: no coin, no timer, nothing expires (vision, principle 3). |

## Paths you may change

`games/tap-merge`, `docs/product/games/tap-merge.md`, `packages/ui` and the look's table (the pairs of `contrast.ts` its
screens use), `apps/play/e2e`, this packet, the plan's log.

## Done when

- All 24 levels can be finished on the ported rules, shown by a test; the daily board is the same for the same date.
- A run left in one mode is still there after playing the others, after a reload, and on a second device.
- The largest save, with every card, badge, star and three runs open, is measured and inside the budget.
- Conformance, `pnpm verify` and `pnpm e2e` pass, and the pictures of every new screen are in the pull request.

## Report

What was kept, changed and dropped; the save's size; what the port taught about the flow around a game, as input to M8.

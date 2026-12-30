# Packet td-numbers: damage on enemies, tallies, the meter

- **Milestone:** M9 of the [P3 plan](../plan.md); REQ-GAMES-029.
- **Tier:** T2. [Q-056](../../../questions.md#q-056-how-much-of-the-numbers-does-one-see-before-touching-a-setting) only
  decides the bases.
- **Worker:** one builder in its own worktree, after its plan is approved; the master reviews, commits and joins it.
- **Depends on:** `td-settings`, `td-feel` (the event of a hit, the simpler picture), `td-act` (the card), `td-apart`.
  Beside it run `td-screens` and `td-studio`.
- **Asked:** the owner, 2026-12-29: "nghiên cứu về cơ chế show damge khi gây sát thương cho quái (có thể bật tắt cho cấu
  hình yếu), giải pháp show DPS cho tháp/player ... tăng tính chi tiết và thú vị" (research how to show damage on
  enemies, which a weak machine can switch off, and how to show DPS for towers and players, for more detail and fun).

## Goal

One sees that a hit lands, which tower does the work, and what each friend brought, without the map disappearing behind
figures and without a weak phone paying for it.

## Read first

[Numbers and the meter](../../../product/games/hex-defense.md#numbers-and-the-meter); [how they are
built](../../../architecture/hex-defense.md#14-settings-hits-and-tallies); [the
note](../../../research/2026-12-29-numbers-settings-and-growth.md#2-numbers-over-enemies).

## Decisions

| # | Point | Proposal `[A]` |
| --- | --- | --- |
| N1 | One event | A hit says everything once; sound, sparks, numbers and tallies read it. |
| N2 | Tallies | In the state, for each wave and player and for each tower; whole numbers. A new version of the rules. |
| N3 | Drawing | One instanced mesh, room for 96, digits from one image. No page element for a number. |
| N4 | Fairness | What a hit gains because its target walks in frost counts for the frost tower whose ice it is; holding has its own row; no order from best to worst among players. |
| N5 | No reward | The step never reads a tally. |
| N6 | The HUD | The meter and the charts are files of their own in `client/hud/`, asked for after the first picture; without them the game goes on without figures. The end of a level belongs to `td-screens`: the charts are a list of things that can be placed there. |
| N7 | Left out | A film of a finished game, comparing with an earlier game, sharing figures. |

## Paths you may change

`games/hex-defense/`: `rules/`, `bots/` where a new version of the rules asks for it, `client/scene/`, new files in
`client/hud/` and `client/ui/`, a new `client/counting.ts`, `test/`. Additions only in `client/showing.ts`,
`client/play.ts`, `client/game.ts`, `client/save.ts`, `client/settings/list.ts`, `client/ui/settings-words.ts` and, in
`client/hud/`, `what.ts`, `where.ts`, `paint.ts`, `hud.ts` and `icons.ts`. Pages under `docs/` are the master's.

## Done when

- **The sums are right:** what towers dealt equals what enemies lost, over whole games of every level; what players
  dealt equals the same.
- **The game is the same:** without the tallies the state is step for step that of before.
- **Cost:** with the CPU 6 times slower, a picture with 12 new numbers spends at most 1 ms of script on them, and the
  open list at most 10 ms, at most eight times a second (in the trial 0.2 and 8). The rules take at most a fifth longer.
- **Off is off:** nothing is made, nothing is drawn.
- Script before the first picture grows by at most 2 kB.
- Every number reads at 4.5:1 by day, night and snow; reduced motion keeps them still.
- On a phone on its side the list and the result stay on the screen; pictures in the pull request.

## Report

Built 2026-12-31. **Still to come: the owner, after ten minutes with it: do the numbers please or disturb, above all in a
crowd with twenty towers?**

| CPU 6 times slower | In the trial | On GitHub's machine | Budget |
| --- | --- | --- | --- |
| A picture with 12 new numbers, for them | 0.2 ms | 0.1 ms | 1 ms |
| The open list, one refresh, twice a second | 8 ms | 7 ms | 10 ms |
| The rules, with 3 to 16 towers | – | 9 to 17% longer | 20% |
| Script before the first picture | – | 1.8 kB more | 2 kB |

- **The sums hold:** whole games of every level by the builder; 80 random games of one to three players with 593,000
  steps, 3,800 sales in the middle of a wave and 821 saves opened again by the reader. No fault in either.
- **The game is the same,** step for step, with the tally, without it, and as under the rules before.
- **What the review found** (a second reader): nine points, all mended, each with a test. Each start of the built game
  stood still for 1.5 s, by a line of the build that the master had asked for ([the lesson](../../../lessons.md)). A
  tower sold and built anew dealt damage below nothing for some seconds. On many phones "Chi tiết" left out what
  a tower had done, and the setting "Sau mỗi đợt" showed nothing on a phone on its side.
- **Settings take two pages** at the largest size on a phone upright, with these two more; the last row turns the page.
- **Guesses** `[A]`: from a tenth of all damage helping others is praised, from 30 seconds holding enemies.
- **The charts of the result** are drawn and tested; `td-screens` places them. With the meter off they are not shown.

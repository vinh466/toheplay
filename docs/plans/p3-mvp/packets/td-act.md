# Packet td-act: acting on a chosen cell

- **Milestone:** M9 of the [P3 plan](../plan.md); REQ-GAMES-025, REQ-GAMES-026.
- **Tier:** T2. The owner made [Q-049](../../../questions.md#q-049-where-do-the-actions-of-a-chosen-cell-stand),
  [Q-050](../../../questions.md#q-050-how-does-one-act) and
  [Q-051](../../../questions.md#q-051-how-does-a-tower-say-what-it-does). settings of the player (2026-12-29): this
  packet builds the base and every other way, `td-settings` brings the list that chooses.
- **Worker:** the master builds; a `reviewer` at effort high reads the change `[A]`.
- **Depends on:** `td-parts` (the panels stand apart), `td-camera` (the chosen block, the glide), `td-world` (the step
  that bakes the models), `td-hud` (what its buttons and card are drawn with).
- **Asked:** the owner, 2026-12-28, in chat: "có thể chọn tile thì show action trên và dưới cái đang chọn đc k, có thể
  chọn action r show ra panel option/custom gì đó cũng là dạng mở rộng đc, các tower cần cách thể hiện nọi dung thông số
  chẳng hạn để player hiểu" (when one chooses a tile, could the actions show above and below it; could an action then
  open a panel of options or settings, a form that can grow; towers need a way to show what they do, their numbers for
  example, so that a player understands).

## Goal

A chosen cell says what can be done there, what it costs and what one gets, before anything is paid. One panel carries
every choice to come. All of it is drawn from lists, so the next tower, form or setting changes no screen.

## Read first

[Acting on a cell](../../../product/games/hex-defense.md#acting-on-a-cell); [Panels and
input](../../../architecture/hex-defense.md#9-the-hud-panels-and-input) and the clock's
[reading](../../../architecture/hex-defense.md#2-flow-and-clock); [the
note](../../../research/2026-12-29-acting-on-a-cell-and-last-forms.md), above all what was wrong first.

## Decisions

| # | Point | Proposal `[A]` |
| --- | --- | --- |
| A1 | The lists | What can be done, what a tower is and what a panel offers are pure functions: state in, lists out, tested without a page. Buttons, keys and spoken labels read the same list. |
| A2 | The placing | One pure function that knows the four ways of Q-049. The setting names the one in use. |
| A3 | What it is worth here | The trial table, a new file in `rules/` that plays the rules as they are. No number of a tower is written twice. |
| A4 | The pictures | Taken from the models by the step that bakes them. |
| A5 | Reading | A fifth of the steps in the clock, alone only; built with `td-settings` for a chosen cell and the drawer. The new panel and the pointing mouse join them. The rules do not know. |
| A6 | Left out | Last forms and the choice of aim (`td-forms`); the levels, the coming wave, the result, the pause and level 1's lesson (`td-screens`). |

## Paths you may change

- New: `games/hex-defense/client/ui/` for the actions, the facts, the placing and the one panel;
  `games/hex-defense/rules/` for the trial table alone; their tests in `games/hex-defense/test/`.
- `games/hex-defense/client/`: the clock, the words, the styles, and where the flow takes a tap; the step that bakes the
  models, for the pictures.
- `apps/play/e2e`, `docs/product/games/hex-defense.md`, `docs/architecture/hex-defense.md`, this packet, the plan's log.

Not the rules' step, the numbers of `content/`, or the scene beyond the pale tower and the second ring.

## Done when

- **Every cell of every level there is,** at 360 × 780, 780 × 360 and 1280 × 800: nothing off the screen, nothing over
  another, every target 44 px and more. How much of the road in reach is hidden goes in the log beside the trial's: 28%
  for a free cell and 39% for a tower on a phone upright, 19% and 29% on its side.
- **No button moves away from under the finger** between the first touch and the second: 6 px at most, as in the trial.
- **Built, raised and sold** by touch, by mouse and from the keyboard, in Chromium and WebKit; the spoken labels say
  what the buttons say.
- **Looking changes nothing:** after a first touch and letting go, the fingerprint of the game is the same. The same
  orders at the same steps give the same game however long one reads.
- **A card is ready** within 100 ms on a land for one player and 200 on one for three, with the CPU 6 times slower (in
  the trial 70 and 170).
- Conformance, `pnpm verify` and `pnpm e2e` pass; each state is in the pull request as a picture, upright and on its
  side.

## Report

What was built and what was left; the hidden road and the time of a card; what the owner should try with a thumb:
whether the finger hides the block, and whether the three rows are understood without being told.

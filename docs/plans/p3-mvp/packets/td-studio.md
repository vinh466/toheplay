# Packet td-studio: drawing a level, letting machines play it, writing it to a file

- **Milestone:** M9 of the [P3 plan](../plan.md); REQ-GAMES-030.
- **Tier:** T2, on the developer's machine only. **It waits for the owner's answer** to
  [Q-057](../../../questions.md#q-057-does-the-mvp-bring-a-studio-and-for-whom) and for
  [ADR-0016](../../../decisions/0016-levels-as-packs-and-a-studio.md).
- **Worker:** the master builds; a `reviewer` at effort high reads the change `[A]`.
- **Depends on:** `td-levels` (the pack), `td-world` (the land), `td-balance` (the machines).
- **Asked:** the owner, 2026-12-29: "có thẻ có cả studio" (perhaps with a studio).

## Goal

The levels still to make are drawn, tried and balanced in one page, with the picture and the rules the player gets.

## Read first

[Packs and the Studio](../../../architecture/packs-and-studio.md); [the
note](../../../research/2026-12-29-numbers-settings-and-growth.md#4-a-studio), above all what stood in the way.

## Decisions

| # | Point | Proposal `[A]` |
| --- | --- | --- |
| U1 | Where | A second page in `games/hex-defense`, opened by `pnpm lab`. Not in the image that is delivered. |
| U2 | Writing | A small server of the lab, on this machine only, writes the pack into `content/levels/`. A person commits it. |
| U3 | Computing | Machines play in workers, as many as the machine has to spare. |
| U4 | Finished means | The checks pass, machines have played it, and the maker has won it; the Studio shows which of the three is missing. |
| U5 | Left out | Sign-in, the server, phones, new towers, models, two people at one level. |

## Paths you may change

`games/hex-defense/` (`studio/` new; `content/levels/`; elsewhere only what must be split further), the lab's script,
`docs/architecture/packs-and-studio.md`, this packet, the plan's log. Not the rules' step, not the contract.

## Done when

- Every level there is opens, and written again without a change is the same file.
- A level drawn from nothing goes into the game without a line of code, and its strength was found in the Studio.
- A dragged point stands within 200 ms on a land of 200 cells and 1 s on the largest (in the trial 72 to 172 ms, and 0.4
  to 0.7 s).
- Each fault of the list of checks is said where it is, in words.
- The game is no larger: nothing of the Studio is in what phones load.
- Played by script in Chromium and WebKit; `pnpm verify` passes.

## Report

How long one level took from nothing to finished, and where the time went; what the owner reached for and did not find.

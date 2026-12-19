# Packet spec-play-look: The look, written down before it is built

- **Milestone:** M3 of the [P3 plan](../plan.md); REQ-PLAY-009 and REQ-PLAY-010, and the look side of REQ-PLAY-002,
  REQ-PLAY-003 and REQ-PLAY-007.
- **Tier:** T2. The spec is [The look](../../../architecture/look.md); the owner reviews it before `play-look` starts.
  Two points in it are the owner's to decide: Q-027 and Q-028.
- **Worker:** the master writes; opencode scouts through `pnpm crew` ([Crew](../../../guides/crew.md)) inventoried
  today's screens and v1's look; a `reviewer` at effort high reads the spec.
- **Depends on:** nothing.

## Goal

A spec `play-look` can build without guessing: the voice, the tokens and their contrast, the themes, the shelf's card,
the frame's way back, the install how-to, the copy of each screen, a checklist and the tests.

## Read first

The plan's M3; REQ-PLAY-002, 003, 007, 009, 010; `docs/architecture/play.md` (routes, the frame, offline); the crew
reports `play-ui-inventory` and `v1-hub-look` (local to the master's machine, in the git-ignored `.crew/runs/`; what the
spec uses from them is stated in it).

## Decisions

| # | Point | Proposal `[A]` |
| --- | --- | --- |
| L1 | Where the spec lives | `docs/architecture/look.md`, linked from `play.md` and REQ-PLAY-009, like identity's spec. |
| L2 | What carries over from v1 | Its voice, palette and install steps; not its tabs, family register, rooms, sharing or theme picker. |
| L3 | Dark brand | `#c8402a` in both themes: v1's dark `#e26045` gave white text 3.50:1, under AA. |
| L4 | Theme choice | The device's only, through CSS; no picker, cookie or script. |
| L5 | Card picture | A colour band from the game id until the manifest has a cover (owner's [Q-027](../../../questions.md#q-027-covers-and-hooks-on-the-shelfs-cards)). |

## Paths you may change

`docs/architecture/look.md`, `docs/architecture/play.md`, `docs/product/requirements/play.md`, `docs/questions.md`,
this packet, the plan's log.

## Done when

- The spec covers every point of the goal, with contrast ratios computed for every pair it names.
- REQ-PLAY-009 links the spec; `play.md` points to it for the look and copy.
- A `reviewer` at effort high read it; findings fixed or answered.
- `pnpm verify` passes. The owner has Q-027 and Q-028.

## Report

The spec's path; the crew runs used and their verdicts; the owner's questions.

# Packet td-light: the night is a rule, and lamps are towers

- **Milestone:** M9 of the [P3 plan](../plan.md); REQ-GAMES-018, REQ-GAMES-022.
- **Tier:** T2. The rule was decided in [Q-035](../../../questions.md#q-035-is-light-a-rule-of-thủ-thành); this finds its
  numbers. A new version of the rules.
- **Worker:** one builder in its own worktree, after its plan is approved; the master reviews, commits and joins it.
- **Depends on:** `td-numbers` (the event of a hit, the version of the rules), `td-world` (colours by hour), `td-balance`
  (the lab).
- **Asked:** the owner, 2026-12-28, of light as a rule: "rất hay, giữ nhé" (very good, keep it).

## Goal

At night one sees where one's towers strike with full force, and a lamp is worth its place. Level 3 is the first where
that decides.

## Read first

[Light](../../../product/games/hex-defense.md#light); lamplight in [the
scene](../../../architecture/hex-defense.md#6-the-scene); [the lab](../../../architecture/hex-defense.md#the-lab); what
was [tried with bots](../../../research/2026-12-28-hex-defense-deep-dive.md).

## Decisions

| # | Point | Proposal `[A]` |
| --- | --- | --- |
| L1 | The rule | An enemy in the dark takes 70% of a hit, in whole numbers, before its armour. Where it stands when it is struck counts, not where it was aimed at. By day and at dusk everything is lit. |
| L2 | What lights | A lamp: cells within its reach, whole cells, as the ground shows them. The keep: two cells. Any other tower: its own cell. |
| L3 | One list | The rule and the picture ask the same function which cells are lit. It is computed when a tower is built, raised or sold, not at each step. |
| L4 | The lamp | A tower that never shoots: `TOWERS` gets a record of light in place of a shot, and no code asks for "lamp" by name. It is chosen, raised, sold and read about as the others; the card says how many cells of the road it lights. |
| L5 | The picture | One picture of light, 256 × 256, seen from above, that land, water and towers read; as many lamps as one likes, one draw. The dark is seen on the ground, and in the simple picture too, for it is a rule. |
| L6 | Not by colour alone | In the dark an enemy keeps its eyes, and its bar is hollow. Numbers of a blunted hit are grey, as with armour. |
| L7 | Before it is dark | The coming wave says that night falls with it. The line of L1 is told once, in the level that brings it. |
| L8 | Level 3 | "Ngã ba đêm", from its sketch, with the lamp as the one new thing; its strength from the lab, whose bots learn to place lamps. |
| L9 | Left out | Ghosts, wind, *Dạ Chúa*: later packets. |

## Paths you may change

`games/hex-defense/`: `rules/`, `content/`, `bots/`, `tools/balance.ts`, `client/scene/`, one line each where a new tower
asks for its words, look and sound, `test/`. Pages under `docs/` are the master's.

## Done when

- **By day nothing changes:** the known games of the levels by day end as before but for the version of the rules.
- **The picture is the rule:** for every cell of every land, dark on the ground exactly where the rule says so.
- **A lamp is worth choosing:** on level 3 the ordinary bot wins at least 10 of 100 more with lamps than without, and
  the level meets the targets of [the balance](../../../product/games/hex-defense.md#balance).
- **Budgets:** draws, triangles and script time as before within one draw; script before the first picture grows by at
  most 3 kB; a step with 120 towers and 400 enemies takes at most a fifth longer.
- Text and bars at 4.5 to 1 on the dark ground; pictures of day, dusk and night in the pull request.
- Conformance and the end-to-end tests pass.

## Report

The table of the lab with and without lamps, at 60, 70 and 80 percent; what the owner should look at: whether the dark
is a pleasure or a nuisance after one game.

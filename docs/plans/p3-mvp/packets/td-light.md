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

Built 2026-12-31. **Still to come: the owner's game of level 3:** is the dark a pleasure or a nuisance; do lamps matter
as much to a person as to the bots, for a part of what they are worth comes from how a bot places them; does it confuse
that "Đèn" is both the tower and what one wins on an island.

An enemy in the dark takes 70%. The two others were played too, each at the strength the lab finds for it:

| In the dark | Strength of level 3 | Ordinary bot, with and without lamps | Weak at "Dễ" | The good one without lamps holds |
| --- | --- | --- | --- | --- |
| 60% | 70 | 86, 68 of 100 | 72 | 25% less |
| **70%** | 71 | 79, 65 | 78 | 12% less |
| 80% | 74 | 75, 64 | 75 | 15% less |

- **A lamp is worth choosing:** 14 of 100 games more with lamps than without; asked were 10. More shells in the waves
  gave them no more worth.
- **Below its target:** the weak bot at "Dễ" wins 78 of 85 `[A]`. It is in the list of what is missed
  (`test/bots.test.ts`), with level 1 (79) and nine trial lands.
- **Lamps cost three draws,** not the one asked for: one for the shape of each level, as for every tower. By night with
  ten lamps 43 calls whole and 38 near; 67 and 61 in the picture that draws the shadows again; most triangles 268,659.
- **Script before the first picture** grew by 2.2 kB, to 219.4 of 220. What shows a night is a file of its own, 3.0 kB.
  Next, if room is needed: what plays the worth of a tower for its card (0.9), or the small map (1.0).
- **A step** with 120 towers and 400 enemies takes as long as before, under 1 ms. The script time of a picture showed no
  difference, on a busy machine `[A]`.
- **By night one reads:** grey numbers at 4.8 to 10.3 to 1, bars at 5.4 and more, worked out from the colours. A lit
  road is 1.72 to 1.76 times as bright as a dark one in both browsers; in snow, alone, 1.48.
- **The rules are version 5,** so a game under way is dropped once; lamps won and settings stay. Level 1 has no night
  any more: at its end one could not have built a lamp.
- **What the review found** (a second reader): nothing against the merge. By night 124,900 hits in 44 random games were
  as an independent reckoning says; by day 165 games were step for step those of before. Four points a player would meet
  were mended: the lesson of the night was lost to who played on within six seconds; each order by night cost one long
  picture (now 22 ms instead of 59 at a CPU six times slower, with 12 towers; by day 8); a lamp's card counted road that
  was lit already; with lamps alone the meter could not be closed.
- **Left:** the lab measures what lamps are worth on 100 games, which may miss the target by luck (over 2,400 pairs it
  is 78.8 against 66.6), so it needs more before the next lamp level; on lands of 60 × 60, which only the Studio can
  make, 54 of 21,600 dots were lit otherwise than the rule says.
- **Not tried:** a real phone; a person winning any of the three levels by these rules.

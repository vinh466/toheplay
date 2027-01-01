# Packet td-content: chapters 1 and 2 whole, poison, and three strengths

- **Milestone:** M9 of the [P3 plan](../plan.md); REQ-GAMES-021, REQ-GAMES-022, REQ-GAMES-031.
- **Tier:** T2. What it brings is decided ([Q-044](../../../questions.md#q-044-how-many-levels-alone-and-how-do-they-grow-harder));
  how it is done is the master's `[A]`.
- **Worker:** three parts, a pull request each. A and B may go side by side; C needs B, and the numbers of A.
- **Depends on:** `td-forms`, `td-soft`.
- **After it:** the *Stop* in the [plan](../plan.md): the owner plays the first two chapters.

## Goal

Eight levels that one wants to play one after the other, each with a question of its own, for a child as for somebody who
is good at it.

## Read first

[Levels](../../../product/games/hex-defense.md#levels), [Balance](../../../product/games/hex-defense.md#balance),
[Towers](../../../product/games/hex-defense.md#towers) and [Bosses](../../../product/games/hex-defense.md#bosses); the
lab in [the architecture](../../../architecture/hex-defense.md#the-lab); the reports of
[`td-balance`](td-balance.md), [`td-bosses`](td-bosses.md) and [`td-forms`](td-forms.md).

## Decisions

| # | Point | Proposal `[A]` |
| --- | --- | --- |
| **A** | **Three strengths** | |
| A1 | Where one chooses | On the plate of the island, before the start: "Dễ", "Vừa", "Khó", with what each means in one line. "Vừa" at first, then what was chosen last. A game under way keeps its own. |
| A2 | What it is | A factor on the level's `strength`, in the state of the game from its start, so that a game, its save and its replay agree. Without it a game is as before. |
| A3 | "Dễ" must be easy | Half the health misses its target (85 of 100 for the weak bot) on ten of 17 lands, worst where enemies come by several roads. So each level may carry a factor of its own for "Dễ" and "Khó", found by the lab as its strength is; 0.5 and 1.5 hold where it carries none. |
| A4 | "Khó" must be possible | Aim: the ordinary bot 10 to 25 of 100, the good one at least 60, one kind of tower none. What cannot be reached is said, not hidden by another number. |
| A5 | Lamps | The third lamp is for a level held at "Khó". A level held at any strength opens the next. "Dễ" is never called less: no word, no greyed lamp. |
| **B** | **Poison** | |
| B1 | What it does | One enemy loses health for a while; armour does not help it. It comes with 2.2, whose shells ask for it. Does it add up on one enemy, or only last longer? The lab tries both; the simpler one wins if it is as good. |
| B2 | Its worth | The targets of the page for every kind of tower: without it the good bot holds a tenth less on 2.2 and 2.4. It must not make cannon or frost needless. |
| B3 | Its looks | Of the family, soft, known in grey at 44 px; its green is not that of the grass and not that of ground lit by night. A poisoned enemy shows it by more than colour. Three levels; no last form. |
| **C** | **Three levels** | |
| C1 | Which | 2.1 Đồi bậc thang, 2.2 Sông và ba cầu, 2.4 Hẻm núi with Đá Tảng, from the sketches of the trial; before and after 2.3, which is in since `td-forms`. Waves of their own, written for the question of the land. |
| C2 | One new thing each | 2.1 a land larger than the screen; 2.2 poison and several gates; 2.4 brutes and Đá Tảng. The level says its one new thing where one sees it, once, as level 1 does. |
| C3 | Who has been farther | Levels come in before one that somebody has held. What is held stays held and open; the new ones are open too, for the one after them is held. |
| C4 | Their numbers | The wishes of the page, each chapter easier at first than the last one's end. 2.3 is searched again with 2.4 after it. |
| C5 | Their names | As on the page. Whoever builds a level plays it, and says what one feels, not only what the bots win. |
| **All** | | |
| D1 | Room first | About 7.8 kB of the first script are the parts of the model reader for what no model of ours has: animation, skeletons, materials that are not baked (`td-soft`, measured). They go when the room is needed. |
| D2 | A look around | Each part ends with one: what of the picture, the colours or the ways between screens could be softer, done where it is small. |
| D3 | Left out | Chapters 3 and 4, ghosts, snow by night, challenges, endless; what a raised lamp gives ([Q-072](../../../questions.md#q-072-what-does-a-raised-lamp-give), open). |

## Paths you may change

`games/hex-defense/` but for `package.json`; `apps/play/dev/scenes/hex-defense.ts` and its scenes. Nothing in
`packages/`, nothing in `apps/*/src`. Pages under `docs/` are the master's.

## Done when

- **Eight levels in order,** each held by the good bot at "Vừa", and the targets of the page met or the miss written
  down with its reason.
- **Without a choice nothing changes:** the known games of today's levels end as before but for the version of the rules.
- **A save from before** opens, keeps its lamps and its game under way.
- **Poison is wanted:** the lab says so for 2.2 and 2.4, and no other tower has become needless.
- **Seen:** every new level by day, dusk or night as it is, upright, lying and wide, from afar and near; the plate with
  the three strengths in both languages at 360 × 640.
- The first script within 220 kB, the page's [budgets](../../../product/games/hex-defense.md#budgets) with the largest
  land and its boss.
- Keys, screen reader, reduced motion; `pnpm check`, conformance and the end-to-end tests pass.

## Report

What each level asks and how it felt to play; the table of the lab; what was dropped; the look around.

## As built: part A, three strengths (2027-01-01)

- **What a player meets:** three words in one soft hollow on the island's plate, a stone that glides to the chosen one,
  and a line on what it means. The title and the pause name "Dễ" or "Khó" beside the level. Another strength on the
  island of the game under way turns "Chơi tiếp" into "Ván mới", which asks before that game is given up.
- **The second reader found eight things,** all mended: an older game played a "Khó" game on as "Vừa" and the lamp was
  given all the same; a newcomer's choice was lost; the plate's arrows left the finger between an open and a closed
  island; free play promised the lamp; five tests stayed green with the fault in place.
- **A2 is done otherwise:** the state holds the strength itself with its number, not a changed `strength` of the level.
  At "Vừa" it holds nothing. The rules keep their version, and no level's hash changed.
- **A3 and A4:** each of the five levels now meets both wishes; "Dễ" goes from 32 to 50% of the health, "Khó" from 123 to
  204%. 1.4, which fourteen changes had not brought near, needed 123% and nothing else.
- **Missed:** one kind of tower at "Khó" on 2.3, and "Dễ" on three trial lands
  ([Balance](../../../product/games/hex-defense.md#balance)). 2.2 is one of them: to look at in part C.
- **Cost:** 0.8 kB of the first script, 209.8 of 220.
- **Not tried:** a real phone, a screen reader by ear.

## As built: part B, poison (2027-01-01)

- **What it is:** a toadstool with a plum cap and lime spots, higher and with one more young one at its foot for each
  level; known in grey at 44 px. Who is poisoned is paler and has two bubbles at the sides, never over the health bar.
  By night its light is half that of the other towers, for it is no lamp. Its figures are smaller and duller than those
  of a blow.
- **B1:** it does not add up. Measured on 2.2 and 2.4 both ways: added up it was worth no more to many towers together,
  and more to poison alone.
- **One rule more than the packet asked** `[A]`: runners are not caught, as frost does not hold them. Without it poison
  alone won 92 to 100 of 100 on the trial's 2.4; with it, none.
- **B2, measured with two settings of the judge:** poison alone wins none. On 2.2 each other tower is still needed (without
  it the good bot holds .51 to .78) and poison is wanted (.92; a tenth less was wished). **Missed on the trial's 2.4:**
  cannon with frost, and poison, are two ways of equal worth, so each alone is enough there. Less reach or a higher price
  did not mend it; the waves of the real level have to part them (part C).
- **The second reader found eight things,** all mended. The worst: darts at enemies just before the keep never worked, so
  a raise could make a tower worse; a broken save would have thrown instead of being refused; eight faults left the tests
  green.
- **What today's levels have of it:** nothing. Known games end as before, and the lab's record came out the same.
- **Cost:** 1.2 kB of the first script, 211.0 of 220. Draws in the fullest picture 62 with every kind at once, 58 with the
  enemies the busiest lands really have; limit 60.
- **Not tried:** a real phone, the sounds by ear, script time after the join.

## As built: part C, three islands (2027-01-01)

- **The second chapter is whole:** 2.1 and 2.2 before 2.3, 2.4 after it. Each has a land of its own look and waves of its
  own, written for its question.

| Level | Question, as it came out | Weak at "Dễ" | Ordinary and good at "Vừa" | Ordinary and good at "Khó" |
| --- | --- | --- | --- | --- |
| 2.1 Đồi bậc thang | inside is full by wave 4 or 5: raise, or go outside | 85 | 86, 100 | 18, 70 |
| 2.2 Sông và ba cầu | one gate at a time until wave 5; shells come left, crowds in the middle, giants right; the bridge left for last leaks | 86 | 79, 100 | 18, 98 |
| 2.4 Hẻm núi | the cells that see three bends: on them alone the ordinary bot wins 98, without them 44 | 85 | 60, 100 | 21, 99 |

- **No target of the lab is missed, but one is met only as a mean:** every tower should be wanted. For the ordinary bot all
  are, poison most on 2.2 (14 wins without it instead of 79). The good bot holds as much on 2.4 without poison and on 2.2
  without frost, and nearly as much there without cannon. Left, and for the owner's games to say.
- **Played by hand,** each from the first wave to the last. That found what the bots do not: at "Dễ" the last wave of 2.1
  took 15 of 20 lives after nine without a loss, and the first enemy took 56 s to reach a tower. Mended: wave 9 tells of
  the last one, three runners open waves 1 and 2, and the same game now ends with 20 lives. From it comes
  `tools/waves.ts`: the lab says how often a level is held, this says when it hurts.
- **2.4 was hard first and empty after:** waves 2 and 3 took 6.9 of the 10.3 lives the weak bot loses at "Dễ"; now 3.8 of
  7.8.
- **C2:** arrows at the gates and one line on each level; the gates are told on 1.3, where there are first several.
- **C3:** an island is open when the one before it is held, or any later one. Who had held 1.4 and not 2.3 goes on with 2.1,
  and 2.3 waits behind it, though it was open to them before; a game under way there goes on.
- **The second reader found eight things.** The worst: a long save of 2.4's last wave was thrown away when the levels came
  after the start, for it was longer than any before. All mended, but for the towers the good bot does not need (above)
  and for the arrows, which who held 1.3 before is not told of.
- **On the way:** five kinds on the wave's card ran under the camera's buttons; they stand in one row now.
- **Cost, processor slowed six times:** 2.4's last wave with 96 enemies, Đá Tảng and five last forms: 40 draws of 60, 16 ms
  of script in the middle and 30 at the slowest. Near by, the one picture that draws the shadows again has 378,000
  triangles, over the 350,000 wished. First script 212.2 kB of 220.

# Packet td-bosses: the first two bosses, and the level that closes chapter 1

- **Milestone:** M9 of the [P3 plan](../plan.md), stage 4; REQ-GAMES-018, REQ-GAMES-022.
- **Tier:** T2. What the bosses do was settled with
  [Q-044](../../../questions.md#q-044-how-many-levels-alone-and-how-do-they-grow-harder). A new version of the rules.
- **Worker:** one builder in its own worktree, after its plan is approved; a second reader; the master reviews and joins
  it.
- **Depends on:** the stop of 2026-12-31, `td-art`, `td-light`.
- **Asked:** the owner, 2026-12-31, after playing three levels: "tôi choi thu r, trai nghiem tot, bat tay theo huong đó
  đi" (I have played it, the experience is good, set to work in that direction).

## Goal

The fourth island, "Vịnh móng ngựa", ends with Mẹ Nhầy. One sees her coming a wave ahead, understands from what she does
what stops her, and wants to try again after losing to her. The second boss, Đá Tảng, is built and tried on its land,
and waits for its level.

## Read first

[Bosses](../../../product/games/hex-defense.md#bosses), [Levels](../../../product/games/hex-defense.md#levels),
[Balance](../../../product/games/hex-defense.md#balance); [State, commands,
events](../../../architecture/hex-defense.md#3-state-commands-events) and [the
scene](../../../architecture/hex-defense.md#6-the-scene); [the trial's
numbers](../../../research/2026-12-28-borders-campaign-and-bosses.md#7-bosses-and-strength); the reports of
[`td-art`](td-art.md) and [`td-light`](td-light.md).

## Decisions

| # | Point | Proposal `[A]` |
| --- | --- | --- |
| B1 | Two now, three later | Mẹ Nhầy and Đá Tảng close chapters 1 and 2. Song Sinh, Dạ Chúa and Vua Gai come with the levels that need them (`td-content-2`) or with friends (`td-coop`): until then their code would be played by nobody. |
| B2 | Room first | The first script has 0.6 kB left. Before anything is added, at least 2 kB leave it: what plays the worth of a tower for its card, the small map, or what the builder finds. |
| B3 | A boss is an enemy | A record in `content/` like the others, with a deed: one function for each deed, called once a step after the blows have fallen. No code asks for a boss by name. Whole numbers, no chance. |
| B4 | Mẹ Nhầy | At each quarter of her health lost, and when she falls, five small slimes come out where she stands. They cost a life each and give no gold. They come out close together and tough enough that single arrows are too slow for them, while two cannonballs take them all: that is how she asks for cannons. Struck through two quarters at once she calls twice. |
| B5 | Đá Tảng | Armour that takes 14 off every hit; from half its health on it walks twice as fast. His health is what lets the gorge meet its wish; the trial's was too much. |
| B6 | It costs lives, not the game | 10 of 20. It was 15, but by the time she comes the ordinary bot has 12 left: of 31 games in which she got through it won one. |
| B7 | Told a wave ahead | The plate of the wave before names it; the full plate says what it does in one line, as for the others. When it comes, red arrows run once along its road. No line says how to beat it. |
| B8 | Its bar | One wide bar below the waves, in the place the HUD keeps for it (Q-068), with a mark at each quarter where something happens. Not a second one over its head. |
| B9 | The look | From the free pack the others are from (CC0), half again as wide as a brute, so that it fills its cell and hides no tower, its own way to walk and fall. Told apart from the slime by shape, not size alone. A file of its own, asked for with its level. |
| B10 | Sound | One sound when it comes, one for the deed, one when it falls, from the packs already credited. |
| B11 | The level | The land of the trial, ten waves, dusk, Mẹ Nhầy in the last. Its strength from the lab, wish 75; its name and question; its lamps as for the others. |
| B12 | Raising a lamp costs more | **Withdrawn** the same day. It was to be 50 and 80 instead of 30 and 50. But a second lamp for 30 does more than any raise, so a dearer raise makes a weak choice weaker. What a raised lamp should give is asked in [Q-072](../../../questions.md#q-072-what-does-a-raised-lamp-give). |

## Paths you may change

`games/hex-defense/`: `rules/`, `content/`, `bots/`, `tools/`, `assets/`, `client/`, `test/`. Not `game.json`,
`vite.config.ts`, `package.json` or `client/sound/music` (they are `on-demand`'s until it is in), and nothing in
`packages/` or `apps/`. Pages under `docs/` are the master's.

## Done when

- **Without a boss nothing changes:** the known games of the first three levels end as before but for the version of the
  rules.
- **What it does is the same everywhere:** the same orders give the same game in Node, Chromium and WebKit, also when it
  is saved in the middle of a deed.
- **Level 4 meets the targets** of [the balance](../../../product/games/hex-defense.md#balance), with the boss; and one
  kind of tower alone does not win it.
- **A boss that gets through** costs 10 lives, and the end says who it was.
- **Budgets:** the first script ends no larger than it began, 219.4 kB; draws, triangles and script time within the
  page's table with the boss and its small ones on the screen.
- **At 360 × 640, 360 × 780, 844 × 390, 667 × 320 and 1440 × 900** its bar hides neither a button nor the chosen cell's
  card.
- Reduced motion, keys and spoken labels; conformance and the end-to-end tests pass; pictures in the pull request.

## Report

Built 2026-12-31; PR #79. **Still to come: the owner's game of level 4:** does she feel like a boss; are the arrows, the
bar and her sounds right (nobody has heard them but by measure); is it a fair end of the chapter.

| 100 games each, a boss costs 10 lives | 1.4 Vịnh móng ngựa, Mẹ Nhầy | 2.4 Hẻm núi, Đá Tảng, a trial still |
| --- | --- | --- |
| Strength | 84 | 51 |
| The ordinary bot, the good one | 72, 100 | 62, 100 |
| The weak one at "Dễ" | 86 | 73, below its target as before |
| Bows alone; without cannons | 2; 44 | 12; 18 |
| Without losing a life | 4 of the wins | 18 |
| How long | 8.6 minutes | 11.8 |

- **Mẹ Nhầy asks for cannons through her small ones:** armour 12 and 20 health, five within one cell. More health for
  them, or for her, did not do it; more shells in the waves were not needed. The edge is sharp: at strength 76 instead
  of 84 bows alone win 54. The good bot wins 17 of 100 with bows alone, on level 2 all of them.
- **10 lives, not 15:** of 300 games she got through in 45, and 8 of those were still won; at 15 it was one of 31.
- **The small ones wear her model,** not the walker's as first built: they have armour and walkers have none.
- **The red of the arrows is dark, with a pale edge.** No single colour stands 3 to 1 off the road at every hour; one of
  these two always does.
- **What left the first script:** how the settings are painted, what a tower is worth, the small map, 16 colours nothing
  was painted with. It is 219.4 kB as before, so **whoever adds to it next has to make room first.**

**What two readers found.** In the rules nothing: 400 random games with several bosses, saved before every step, ended
the same. Mended before the merge:

- Three wrong rules that no test would have caught; a boss's bar hidden by a tower's panel on a phone held on its side,
  and moving when it opened held upright; her fall not told to who listens; a model that failed once not asked for
  again; the end of a lost game telling what stops the small ones.

**Left**

- **"Khó" is out of balance on this level** (the ordinary bot wins none); it can be chosen only from `td-content` on.
- **A word new to the HUD** sends the whole sheet of letters to the graphics card. Older than this packet, and it may be
  nothing on a real phone; to be measured on one, or sent in parts.
- The note that time slows can lie under a high cell's buttons, where it turns faint. The cross of a tower's panel
  touches the end of the cannon's sentence. With a card open 30.9% of 412 × 763 is covered, 29.6 before; the page allows
  26.
- **Not tried:** a real phone; a person winning the level.

---
id: RES-2026-12-28-borders-campaign-and-bosses
title: Whose land is whose, sixteen lands alone, and three large ones with bosses
status: draft
date: 2026-12-28
sources:
  - docs/research/2026-12-28-large-maps-and-co-op.md
  - docs/research/2026-12-28-hex-defense-deep-dive.md
  - docs/product/games/hex-defense.md
---

# Whose land is whose, sixteen lands alone, and three large ones with bosses

- **Depth:** R3. The throwaway world and the bots' lab of the [last round](2026-12-28-large-maps-and-co-op.md), grown in
  a scratch folder; nothing of it is in the product. **Tried** was run here; **read** is from the page it links to,
  opened on 2026-12-28; other links are search summaries.
- **Asked for:** the owner, 2026-12-28, in chat: "cần thể hiện ranh giớ giữ các vung người chơi thể hiện vùng của mình"
  (show the borders between the players' lands, and which is mine); "hình ảnh chọn tile có thể là highlighed cái cục đó
  luôn k, hiện tại vẽ trên bề mặt thấy k hay" (could choosing a tile light up the whole block; drawn on the surface, as
  now, does not look good); "đa dạng các map cho người chơi qua chế độ đơn, qua màn, tăng độ khó thử thách" (many
  different maps for playing alone, level after level, harder and more challenging); "chế độ coop sẽ là các màn thật sự
  to cố định chia rõ vùng, có thể vùng riêng cùng chung với đường đi thử thách, đảm bảo lượng tiền farm, người chơi cần
  có trình mới cùng nhau qua màn đc, có độ khó, nhìu boss, chọn chế đọ vô hạn, hữu hạn, có thành tựu" (co-op on truly
  large fixed levels with clear lands, perhaps one's own beside a common one with the challenge's road; enough money to
  earn; players need skill to get through together; difficulty, many bosses, endless or finite to choose, achievements).
- **Added while this ran:** "có thể lam dạng map đó hỗ trợ 3 người thì 3 vùng + 1 vùng chung neus cần, còn nêu vào trận
  thiếu người thì vùng đó thành vung chung nha" (such a map can serve three players with three lands and a common one if
  needed; when a match starts with someone missing, their land becomes common).

**In one line:** all of it fits the engine as it is. A glowing line on the ground with flags where a road crosses shows
whose land it is; the chosen block rises and lights up; sixteen lands grow harder, from 94 to 45 wins of 100 for an
ordinary bot; and three lands of about 1,000 cells, five bosses and three strengths make a game that ordinary players
win half the time and only good ones win at its hardest.

**It turns round** three things written before: "no bows" is no challenge, it makes the game easier; the second and
third lamp say the same thing; and closing the gates of a missing friend, as
[Q-033](../questions.md#q-033-by-which-rules-do-two-or-three-hold-the-keep-together) had it, is worse for those who stay
than leaving them open.

**Not known:** no phone, no real Safari, no person playing, no network. **Bots compare rules; they do not set the
balance.** The good bot has three fixed plans, so its results come in steps of a third. The lab knows bows, cannons and
frost only: lamps, poison and ghosts will move every number here.

## 1. Borders

One view, 900 × 640.

| | Calls | Triangles | Seen |
| --- | --- | --- | --- |
| None | 25 | 125k | nobody can tell whose cell it is |
| A glowing line on the ground, each side in its own colour | 25 | 125k | clear from near and far; the land stays clean |
| The whole land tinted | 25 | 125k | clear, and muddies grass, autumn and snow |
| A fence | 26 | 139k | lost among trees; unseen from afar |
| A low wall | 27 | 164k | strong and heavy; hides cells |
| **The line, and two flags where a road crosses** | 26 | 126k | chosen `[A]` |

- **The line is not a thing, it is the ground's own colour:** one small picture, a dot for each cell, says whose it is
  and which sides are borders, and the ground reads it. It costs no draw. It grows wider as one zooms out, so it is as
  clear on the whole map as near.
- **It glows inward only,** so each side keeps its colour. Red Blob does the same with a clip region and "a blurry line.
  This keeps the blurry part [inside the empire](https://www.redblobgames.com/x/1744-territory-outline/)" (read).
- **Flags stand where it matters:** at the crossing, where an enemy of mine becomes a friend's.
- **While building,** other lands turn dim and grey, and one's own free cells a little lighter. The small map shows
  one's own land stronger.

## 2. The chosen block

| | Calls | Seen |
| --- | --- | --- |
| A ring drawn on the surface, as in the game now | 30 | flat; lost on slopes and in grass |
| The whole block lit | 27 | clear by night, weak at noon |
| The whole block raised and lit | 27 | clear |
| **Raised, lit, and with a bright rim** | 29 | chosen `[A]`: the tower on it rises too |

- **What it says by colour and by movement:** amber, one can build; blue-grey, not enough gold; red and a short shake,
  not here; white, my tower; pale blue, a friend's. Never a player's own colour: another maker [moved what can be chosen
  from team colours to neutral](https://codename-b.itch.io/pocket-epoch/devlog/1454956/hoverselection-language) for the
  same reason (read).
- **The reach** is shown by lighting the road inside it, not by a disc over the ground.
- The rim is a slightly larger shell around the one block. An outline over the whole screen is [slow in
  Three.js](https://discourse.threejs.org/t/performance-issues-with-three-outlinepass/7363) (a forum thread) and was
  left out.

## 3. Sixteen lands alone

Four chapters of four. In each, a level brings one new thing, the next two turn it about, and a boss closes: Nintendo's
levels go by [introduce, develop, twist,
conclude](https://www.mcvuk.com/development/video-nintendos-level-design-secrets-in-four-steps), and Kingdom Rush brings
[one new thing a level](https://www.gamedeveloper.com/design/kingdom-rush---the-wonderful-campaign-level-design) (read).

Of 100 games, how many each bot wins: weak / ordinary / good. "Health" is the factor on the enemies' health at "Vừa";
"Dễ" is × 0.6 of it, "Khó" × 1.5. 60 games in each cell, 160 at "Vừa".

| Level | Land | Cells | Roads, in cells | Health | Dễ | Vừa | Khó | A game takes |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 1.1 | Đảo nhỏ | 125 | 24 | 0.42 | 98 / 100 | 91 / 94 / 100 | 83 / 100 | 5 min |
| 1.2 | Hồ giữa làng | 163 | 35 | 0.33 | 100 / 100 | 89 / 90 / 100 | 73 / 100 | 6 |
| 1.3 | Ngã ba đêm | 200 | 23, 26 | 0.55 | 95 / 97 | 59 / 85 / 100 | 57 / 100 | 7 |
| 1.4 | Vịnh móng ngựa, *Mẹ Nhầy* | 232 | 39 | 0.44 | 97 / 100 | 39 / 78 / 100 | 28 / 68 | 10 |
| 2.1 | Đồi bậc thang | 425 | 59 | 0.47 | 95 / 93 | 54 / 81 / 100 | 28 / 68 | 14 |
| 2.2 | Sông và ba cầu | 482 | 21, 21, 22 | 0.21 | 90 / 92 | 68 / 74 / 100 | 37 / 100 | 8 |
| 2.3 | Đường tách đôi | 313 | 28, 29 | 0.36 | 92 / 97 | 16 / 70 / 100 | 13 / 33 | 9 |
| 2.4 | Hẻm núi, *Đá Tảng* | 380 | 54 | 0.62 | 93 / 87 | 22 / 66 / 65 | 17 / 32 | 12 |
| 3.1 | Quần đảo | 356 | 28, 26, 28 | 0.51 | 87 / 90 | 10 / 76 / 100 | 32 / 100 | 9 |
| 3.2 | Bốn cửa | 309 | 19, 15, 19, 15 | 0.30 | 85 / 93 | 24 / 71 / 100 | 3 / 100 | 7 |
| 3.3 | Cầu dài | 174 | 50 | 0.68 | 93 / 87 | 26 / 61 / 100 | 23 / 35 | 14 |
| 3.4 | Hải cảng, *Dạ Chúa* | 322 | 33, 25, 26 | 0.32 | 88 / 93 | 10 / 49 / 100 | 0 / 18 | 10 |
| 4.1 | Rừng rậm | 301 | 52 | 0.70 | 95 / 87 | 28 / 66 / 100 | 22 / 68 | 14 |
| 4.2 | Thung lũng dài | 658 | 70, 23, 47 | 0.60 | 58 / 93 | 5 / 59 / 100 | 7 / 65 | 18 |
| 4.3 | Đồng hồ cát, *Song Sinh* | 332 | 38, 38, 40 | 0.59 | 90 / 85 | 21 / 52 / 100 | 15 / 0 | 13 |
| 4.4 | Ngôi sao, *Mẹ Nhầy, Vua Gai* | 361 | 41, 36, 30, 24, 21 | 0.57 | 28 / 85 | 4 / 45 / 100 | 0 / 100 | 14 |

- **The same enemies on every land would be nonsense:** at one strength the ordinary bot wins from 0 to 73 of 100. So a
  machine looks for each land's number: it halves the range until the ordinary bot wins as often as wished. A curve that
  climbs is then a list of sixteen wishes, and the whole campaign takes a minute and a half to set again.
- **Each chapter starts easier than the last one ended,** so a hard level is followed by a rest.
- **Three strengths serve three kinds of player:** at "Dễ" the weak bot wins 85 and more on fourteen of sixteen; at
  "Khó" the ordinary one wins under 40 from the first boss on.
- **Against it:** the maker of Defender's Quest writes that ["scrolling maps are the enemy of
  FOCUS"](https://www.gamedeveloper.com/design/optimizing-tower-defense-for-focus-and-thinking---defender-s-quest)
  (read). Hence the small map, the arrows, the button for the whole map, and small lands first. Only people can say
  whether that is enough.

**What the first drawings taught:** five short roads to one keep needed enemies as weak as paper (0.16); now they run
into one swirl around it. And a pale road was lost in snow; it is brown now.

## 4. Challenges, lamps and endless

The same sixteen levels at "Vừa" under one condition, 40 games each: wins of 100, ordinary / good bot, on average over
the levels of a chapter.

| Condition | Ch. 1 | Ch. 2 | Ch. 3 | Ch. 4 | |
| --- | --- | --- | --- | --- | --- |
| none | 87 / 100 | 73 / 91 | 64 / 100 | 56 / 100 | |
| No bows | 98 / 100 | 84 / 91 | 76 / 91 | 78 / 100 | easier for ordinary players: no challenge |
| Only six towers | 91 / 100 | 70 / 100 | 70 / 100 | 60 / 100 | changes nothing |
| No frost | 85 / 100 | 59 / 91 | 51 / 100 | 20 / 43 | bites from chapter 2 on |
| No upgrades | 77 / 91 | 54 / 66 | 36 / 31 | 19 / 0 | bites; not for chapter 4 |
| A third of the free cells | 83 / 100 | 56 / 100 | 14 / 57 | 17 / 71 | bites from chapter 3 on; lost by all on two levels |
| One life | 80 / 100 | 30 / 71 | 37 / 67 | 37 / 91 | bites from chapter 2 on |
| Only cannons | 75 / – | 62 / – | 46 / – | 40 / – | wins every game on five levels: a fault to mend |

- **A challenge is one condition named for its level,** chosen among those that bite there and that the good bot still
  wins: one life, no frost, no upgrades, few cells. Kingdom Rush's two extra modes are of this kind: [one
  life](https://kingdomrushtd.fandom.com/wiki/Heroic_Challenge), and [towers
  limited](https://kingdomrushtd.fandom.com/wiki/Iron_Challenge).
- **The lamps should say three things.** "15 lives left" and "none lost" come together: on twelve of sixteen levels
  fewer than 12 games of 100 have one without the other. Better `[A]`: the keep held; no life lost; held at "Khó".
- **Cannons alone are too good.** On 1.1 to 1.3, 3.1 and 4.3 they win every game. The page asks that one kind never wins
  from level 2 on; `td-balance` has its first task.
- **Endless,** with a boss every five waves and enemies 25% stronger each wave after the tenth, on three of the lands:
  the ordinary bot falls at wave 15 or 16, the good one at 15 to 20, after 14 to 25 minutes; the weak one at 6 to 10,
  after 8 to 10. Alone, 71 of 100 such games end in a boss's wave (270 games); together 29 (72 games). At 17% a game
  lasts up to 32 minutes.
- The maker of Core Defense found the endless mode ["turned out to be too
  easy"](https://ehmprah.itch.io/core-defense/devlog/171713/endless-finetuning-181), raised it and had to clear the
  records (read). So a best names the version of the rules it was made with.

## 5. Three large lands for friends

| Land | Cells, free | Own roads, in cells | The bosses' road | What is common |
| --- | --- | --- | --- | --- |
| **Ba vương quốc**, three thirds of a round land | 1,126, 610 | 58, 49 each | 91, once round through all three lands | the middle, around the keep |
| **Ba dải sông**, three strips between two rivers | 1,086, 616 | 78, 28; 61, 30; 41, 39 | the longest, through all three | the ground before the keep |
| **Ba đảo một ngọn đèn**, three islands about one | 945, 592 | 46, 34 each | 94, over the bridges from island to island | the middle island |

- **Each player has two gates;** own roads end in a friend's land or the common one, as decided in
  [Q-039](../questions.md#q-039-does-the-road-in-co-op-cross-a-friends-land).
- **The bosses' road is the shared challenge:** no one can hold it alone, and everyone sees by red arrows where the next
  one will walk.
- **They cost no more to draw** than the lands before, and open too slowly. A phone's screen, CPU 6 times slower, 150
  enemies and a boss; the last column is the script time of a picture, middle and 95%:

| | Calls, near / whole | Triangles, near / whole | Script, ms, near |
| --- | --- | --- | --- |
| Ba vương quốc | 34 / 57 | 174k / 282k | 31 / 51 |
| Ba dải sông | 34 / 61 | 186k / 295k | 30 / 42 |
| Ba đảo | 32 / 64 | 103k / 259k | 31 / 44 |
| Three houses, 546 cells, the same day | 29 / – | 199k / – | 32 / 42 |
| Ngôi sao, 361 cells | 28 / – | 182k / – | 30 / 40 |

- Script time is over the target of 30 ms at 95% on every row, the small ones included, and was 24 / 33 for "three
  houses" in the last round. It is the enemies, not the land; `td-world` has to tune it.
- **They open in 3.6 to 4.0 s** (the valley: 2.7), over the target of 3. A sixth to a quarter of that makes the cells,
  which the game will not do on the phone; and friends wait in the room anyway.

### Who is missing

"Vừa", 60 games each, wins of 100. The land of the missing one is common, its gates stay open, and the gold it would
have started with is shared out. "Mixed" is good players with one weak.

| | 3 play | 2 play, health × 0.8 | × 0.87 | × 0.94 | × 1 |
| --- | --- | --- | --- | --- | --- |
| Ba vương quốc, ordinary / mixed | 45 / 98 | 68 / 93 | 42 / 87 | 23 / 80 | 7 / 70 |
| Ba đảo, ordinary / mixed | 53 / 77 | 80 / 100 | 65 / 97 | 60 / 88 | 43 / 70 |
| Ba dải sông, ordinary / mixed | 53 / 92 | 70 / 83 | 65 / 82 | 40 / 77 | 33 / 65 |

- **One land serves three, two and one:** about × 0.9 for two and × 0.7 for one keep the chances of three.
- **Closing the gates of the empty land is worse than leaving them open.** Two good players then win 0 to 15 of 100 on
  two of the three lands, against 100 with the gates open; on the third they win always, either way (40 games each).
  Most likely because the enemies of the empty land are also its gold.
- **Someone leaves in the middle,** the same rule from the next wave on, × 0.9: at wave 8 three ordinary players win as
  often as if nobody had left (38, 50, 50 against 38, 50, 53). At wave 4 it is 10, 30, 28: hard, not lost. Here the gold
  the one who left still had was shared out; that it stays theirs, as the game's page has it, is not tried.
- **Whoever comes back** waits while the game is played again from its row of orders: 2.2 to 3.6 s for a game of 15 to
  19 minutes (about 145 orders, 8 kB), 5.6 s for an endless one of 28 minutes, with the CPU 6 times slower.
- **From others:** the makers of Orcs Must Die! Deathtrap [set the balance for the full group and scale it
  down](https://robotentertainment.com/news-archive/2024/8/27/6yndnw72net5asysm6nwsyli4os3lq) for each one missing
  (read). The same here.

## 6. Gold

| Who gets a fallen enemy's gold | The poorest player's part of an even share, three ordinary / two good and a weak one | Wins |
| --- | --- | --- |
| The one who strikes last, as in Q-033 | 86, 86, 71 / 58, 75, 70 | |
| Everyone alike | 100 | within the noise of the first |
| By damage done | 89, 87, 78 / 70, 78, 76 | the same |
| **Half alike, half by damage done** | 95, 94, 90 / 87, 92, 89 | the same `[A]` |

100 games each on the three lands, no bosses.

- **The rule decides what is fair, not who wins.** With half and half nobody can steal a kill, the weak one always has
  enough to build, and doing more still pays.
- **How much gold there is decides the game more than anything else:** at × 0.85 three ordinary players win 0 to 15 of
  100, at × 1 38 to 53, at × 1.2 55 to 75. So "enough money to earn" is a number of the level, measured like the
  enemies' health, and the same for all who play it.
- **A building that earns** (a mill: 100 gold, 22 a wave) changed nothing beyond the noise. Not worth a seventh button
  now.

## 7. Bosses and strength

| Boss | What it does | What it asks | Lives |
| --- | --- | --- | --- |
| **Mẹ Nhầy** | calls five small ones at each quarter of its health lost, and when it falls | cannons near where it falls | 15 |
| **Đá Tảng** | armour that takes 14 off every hit; runs once half its health is gone | cannons with frost; bows only at level 3 | 15 |
| **Song Sinh** | two, on two players' roads; one that falls alone stands up after 8 s with half its health | the same moment, in two lands | 10 each |
| **Dạ Chúa** | puts out lamps and stops towers within 2.3 cells for 3.5 s, every 6.5 s | towers farther off, and not all in one place | 15 |
| **Vua Gai** | calls eight runners at two thirds; stops towers and hurries at one third | everything, everywhere | 20 |

- **What each does is what makes friends talk:** the makers of 4:LOOP want coordination to ["emerge from the boss's core
  design, rather than telling players what to do"](https://blog.playstation.com/?p=417985), and show on the map which
  boss will come (read). Here the panel names the boss a wave ahead, and red arrows show its road.
- **A boss that gets through costs 15 lives, not the game.** In Kingdom Rush each [costs all
  20](https://wikily.gg/kingdom-rush/bosses). Alone that leaves five: one can still win, with one lamp.
- **Still too strong for ordinary players alone:** Đá Tảng falls in 25 games of 100 at 2.4, Dạ Chúa in 22 at 3.4, Mẹ
  Nhầy in 72 at 1.4. For `td-balance`.

Three strengths, 12 waves, a boss at waves 5, 9 and 12, 100 games each; wins of 100 on Ba vương quốc, Ba đảo, Ba dải
sông:

| Team | Vừa | Khó | Rất khó |
| --- | --- | --- | --- |
| 3 good | 100, 100, 100 | 100, 100, 94 | 92, 51, 76 |
| 2 good, 1 ordinary | 100, 94, 96 | 88, 78, 70 | 12, 27, 38 |
| 2 good, 1 weak | 99, 80, 90 | 62, 51, 57 | 2, 14, 24 |
| – the same, each for themselves | 71, 45, 3 | 7, 26, 0 | 0, 5, 0 |
| 3 ordinary | 38, 56, 55 | 1, 18, 13 | 0, 1, 0 |
| – the same, each for themselves | 22, 25, 1 | 0, 3, 0 | 0, 0, 0 |

- **"Need skill to get through together" holds:** at "Khó" three ordinary players win 1 to 18 of 100, and two good ones
  carry a weak one half of the time, only if they help. At "Rất khó" three good players win 51 to 92 of 100, and every
  other team loses most of its games.
- **A game takes 15 to 22 minutes,** the upper end of what the owner asked for.
- **Endless together,** 25% stronger each wave, on Ba vương quốc and Ba đảo, 20 games each: three weak players fall at
  wave 8, ordinary ones at 15, good ones at 18, and two good ones with a weak one at 16 to 18; 25 to 33 minutes, the
  weak ones 13 to 15.

## 8. Achievements

- **Few.** In a study of PlayStation games, those with more than 35 trophies fell from 77 to 25 of 100 between 2008 and
  2021 while [the share of people who finish everything grew](https://arxiv.org/pdf/2205.15163), and 70 of 100 of the
  last trophies ask for "all" (read).
- **None that hurts a friend.** Achievements for playing together are ["like playing with
  fire"](https://www.gamedeveloper.com/design/achievement-design-101); those that need grinding are fine only where one
  would play anyway; luck is a bad judge (read). Another guide: measure each person within a small group, and [reward
  the strong for helping the
  new](https://www.gamedeveloper.com/design/the-cake-is-not-a-lie-how-to-design-effective-achievements-part-3) (read).
- **Bots tell how rare one would be,** where it is a matter of skill: no life lost in a co-op game at "Vừa", 35 to 88 of
  100 for three good players, 0 to 5 for ordinary ones; the twins within three seconds, up to 43 and 0. Boss positions
  say what "early" can mean: on most levels they fall past two thirds of the road, so "before half" would be nobody's.
- **What bots cannot tell:** whether people help. They sent towers over only in trouble; each of the three had a tower
  in a friend's land at the end in 0 to 38 games of 100.

The list is in [the game's page](../product/games/hex-defense.md#achievements).

## 9. Proposals

All `[A]`; the choices are [Q-043 to Q-048](../questions.md#q-043-how-are-borders-and-the-chosen-block-drawn).

1. The line with flags, and the block that rises, come with `td-world` and `td-camera`.
2. Sixteen levels in four chapters, given in two halves; three strengths to choose from.
3. Challenges by a condition that bites; lamps that say three things.
4. One land for three, whoever is missing: their land is common, their gates stay open, the enemies a little weaker.
5. Half the gold alike, half by work done.
6. Twelve waves with three bosses at three strengths, or endless with a boss every fifth wave.
7. Twenty-one achievements, each player's own, kept on the device.

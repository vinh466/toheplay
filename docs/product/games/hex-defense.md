---
id: GAME-hex-defense
title: Hex Defense
status: draft
date: 2026-12-28
sources:
  - docs/research/2026-12-28-tower-defense.md
  - docs/research/2026-12-28-co-op-zones.md
  - docs/research/2026-12-28-hex-defense-deep-dive.md
  - docs/research/2026-12-28-large-maps-and-co-op.md
  - docs/research/2026-12-28-borders-campaign-and-bosses.md
  - docs/research/2026-12-29-acting-on-a-cell-and-last-forms.md
  - docs/research/2026-12-29-numbers-settings-and-growth.md
  - docs/research/2026-12-30-a-hud-of-its-own.md
  - docs/plans/p3-mvp/packets/td-slice.md
---

# Hex Defense

- **Game id:** `hex-defense`
- **Name:** Hex Defense in every language (owner, 2027-01-01: "tên game gọi luôn là Hex Defense k cần dịch"). Until then
  it was Thủ Thành in Vietnamese, and older pages call it so.
- **Ages:** not set
- **Themes:** both

The whole game, built or not. Each part has a tier (MVP, NEXT, LATER, IDEA); what is built is only in the
[plan](../../plans/p3-mvp/plan.md#m9--the-tower-defense-alone). `[A]` marks the master's proposal, for the owner to
change; the larger choices are in the [questions](../../questions.md), Q-034 and on.
How the game is made is in [its architecture](../../architecture/hex-defense.md); what was tried is in the [deep
dive](../../research/2026-12-28-hex-defense-deep-dive.md), the [round on large maps and
co-op](../../research/2026-12-28-large-maps-and-co-op.md), the [round on borders, levels and
bosses](../../research/2026-12-28-borders-campaign-and-bosses.md) and the [round on acting and last
forms](../../research/2026-12-29-acting-on-a-cell-and-last-forms.md). Q-049 to Q-054 became [settings](#settings).
Settings, numbers over enemies and the meter come from the [round after
it](../../research/2026-12-29-numbers-settings-and-growth.md).

## Pitch

Lands of hexagons seen from above, from an island that fits a phone to a valley one travels through. Enemies walk the
road to the keep; towers beside it stop them, and at night they strike with full force only where a lamp burns. Alone,
or with friends around one keep. A look of its own, without Tò He's brand (owner, 2026-12-28: "giữ trung lập, kệ tohe
brand đi"; REQ-GAMES-020).

## What it must be `[A]`

1. **Read at a glance.** One look tells what comes, from where, and what each tower does.
2. **Light is a rule, not a decoration.** What looks lit is lit. It is the one thing this game should be known by
   (owner, 2026-12-28: "rất hay, giữ nhé", very good, keep it;
   [Q-035](../../questions.md#q-035-is-light-a-rule-of-thủ-thành)).
3. **Calm.** Nothing counts down, nothing is for sale, nothing is lost by staying away. Orders are taken while the game
   stands still.
4. **Friends need each other.** What one does in their land is felt in the next one's. One weak player may lose the game
   for all (owner, 2026-12-28: "chấp nhận 1 người gà kéo trậnn thua"), and friends who help can prevent it.
5. **One new thing at a time.** Each level brings one new idea, and says it in one line on the map, never in slides.

## A game, from start to end

| State | What the player sees | Goes to |
| --- | --- | --- |
| Levels | The levels with the lamps won in each, and how hard to play; "Một mình" and "Cùng bạn" | Ready |
| Ready | The map, the coming wave and what it is good at, the button that starts it | Wave, Levels |
| Wave | The fight; building goes on; pause and speed | Ready, Won, Lost |
| Paused | The map stands still; looking, building and selling still work | where it was |
| Won, Lost | The lamps won, who got through, and what would have stopped them | the same level, the next one, Levels |

- The first opening goes straight to Ready on level 1: no title screen, no name to give (vision, "play first").
- A game left in the middle opens again at the very step it was left. Leaving a level never loses the lamps won.

## Rules

MVP, unless a line says otherwise.

- **The map** is hexagons (owner, 2026-12-28: "định rõ từ đầu luôn là 1 ô ta sẽ làm hình lục giác"). Towers go on grass;
  the road, trees and rocks take none.
- **The road is fixed** (owner, 2026-12-28: "cố định cho MVP"). A level may have several gates whose roads join, and a
  road that splits. Open ground, where towers make the road, is LATER
  ([Q-038](../../questions.md#q-038-does-thủ-thành-get-open-ground-where-towers-make-the-road)).
- **A wave starts when the player says so.** Nothing counts down, and starting early pays nothing.
- **Towers have three levels.** Selling gives back 70% of what was spent; all of it before the next wave starts, so a
  wrong tap costs nothing `[A]`. A [last form](#last-forms) follows the third where the
  map allows it.
- **Money** comes from each enemy that falls and from each wave cleared. There is no interest and no other currency.
- **Lives:** 20. A level is won after its last wave, lost at 0.
- **Three strengths** `[A]`: "Dễ", "Vừa" and "Khó", chosen on the island's plate before the start, each with one line on
  what it means. "Vừa" at first, then what was chosen or played last, and going on with a game counts as playing it; a
  game under way keeps its own. They give the
  enemies half, all and one and a half of the level's health, or what [the lab](#balance) finds for that level. Any of
  them opens the next level.
- **Three lamps for a level:** the keep held; no life lost; held at "Khó". Where a game cannot win the third, its end does
  not speak of it.
- **Aim:** each tower takes the enemy nearest to the keep; frost first takes one that is not slowed yet and that it can
  hold. A player may choose the aim of a tower where the map allows it
  ([Q-054](../../questions.md#q-054-may-a-player-say-whom-a-tower-aims-at)) `[A]`: among nearest the
  keep, the strongest, nearest the tower and the last of the line.
- **A hit** does its damage, times what the pair adds, times the light, each to a whole number, less the armour, and
  never less than 1.
- **A cannonball falls where it was aimed** `[A]`; whoever is quick has left by then. An arrow follows its enemy.
- **One poison at a time in an enemy** `[A]`: a later dart makes it last longer, a stronger one takes over, a weaker one
  changes nothing. Added up it was worth no more to many towers together and more to poison alone. The tower lets pass
  whoever would reach the keep before it works once. Frost keeps them longer in reach, brittle ice adds its percent, the
  dark takes its part. Bosses take it like others; what Mẹ Nhầy calls is born without it.
- **Frost cannot hold a runner** `[A]`. Held, runners would be easy for cannons, and nobody would need a bow.
- Every number is in `games/hex-defense/content/`. The lab below decides them, not this page.

### Towers

| Tower | What it does | Best against | Tier |
| --- | --- | --- | --- |
| **Cung** (bow) | Fast, one enemy | runners | MVP |
| **Pháo** (cannon) | Slow, a group; 60% more on an enemy slowed by frost `[A]` | crowds; brutes, with frost | MVP |
| **Băng** (frost) | Slows a group to half its speed | crowds and what is strong, with cannons | MVP |
| **Đèn** (lamp) | Does not shoot; lights the cells up to 2 around it, 2.7 at level 2, 3 at level 3; 30, 30 and 50 gold `[A]` | the dark, ghosts | MVP |
| **Độc** (poison) | One enemy loses 10, 17 or 27 health a second for 8 seconds; armour does not help it, and no dart catches a runner. 80, 80 and 130 gold `[A]` | shells, brutes | MVP, from 2.2 on |
| **Chuông** (bell) | Does not shoot; the towers beside it shoot faster `[A]` | – | NEXT |
| A last form after level 3, one of three `[A]` | [below](#last-forms) | | [Q-052](../../questions.md#q-052-does-a-tower-end-in-a-last-form-chosen-from-several) |
| Nỏ lớn (ballista) | One shot through a whole line | long roads | IDEA; proposed as Nỏ Thần, a last form of the bow |

Six are as many as one looks at without searching `[A]`; on a phone they fit in one row at the bottom, or in two rows of
three at the block. No soldiers that block the road: they hide the enemies and need orders of their own `[A]`.

### Last forms

REQ-GAMES-027. The map says whether there are any
([Q-052](../../questions.md#q-052-does-a-tower-end-in-a-last-form-chosen-from-several)) (owner, 2026-12-28: "nâng cấp mở
rộng thêm dạng ultimate nhìu dạng (chọn 1) khi đủ level", upgrades that go on into "ultimate" forms, several, choose
one, once the level is enough). Names and what each does are `[A]`.

| Tower | Last form | What it does | At home |
| --- | --- | --- | --- |
| Cung | **Mưa Tên** | Shoots three enemies at once | crowds with little health |
| | **Nỏ Thần** | One bolt through the whole line | a straight stretch |
| | **Mắt Cú** | Shoots very far, through armour, at the strongest | bosses, thick armour |
| Pháo | **Dầu Lửa** | Leaves fire on the road for 3 seconds; armour does not help | bends, where they walk slowly |
| | **Thần Công** | One very strong shot, wide, slow to load | the large ones, bosses |
| | **Pháo Chùm** | Breaks in three along the road | long lines |
| Băng | **Bão Tuyết** | Everyone in reach walks slowly and is hurt | crossings, several roads |
| | **Đóng Băng** | They stand still for more than a second | just before a cannon |
| | **Băng Giòn** | Whoever wears ice is hurt more by every tower | many towers together |

- **At level 3 a tower takes one of its three, once.** The three of a tower cost the same, 200 gold for bow and cannon,
  160 for frost `[A]`, so one weighs the place and the enemy, not the price. It stays to the end of the game; selling
  the tower is the way out.
- **How many of each** the map says: each form once for each player, the base `[A]`, or as many as one pays for
  ([Q-053](../../questions.md#q-053-how-many-towers-may-take-the-same-last-form)).
- **Seen before it is paid for:** between waves the one being looked at plays on the real road. Choosing it is answered
  by light, a ring and sparks.
- **Known from afar and without colour:** each has an outline of its own, and all have a golden ring at the foot.
- **Ideas, not tried:** for the lamp Hải Đăng and Đèn Trời, for poison Dịch Lan and Ăn Mòn. The bell has none.
- **A tower that is ready for one carries a small golden sign,** so nobody has to remember which it was.
- **No wrong choice, for now:** by the bots the three of a tower are worth about the same. "At home" says what each is
  meant for; whether the place should decide more is settled once people have played them.
- **Forms of cannon and frost come into their own late:** most of what they add comes in the last third of a game. Frost
  is the weakest measured over a whole one, and stays so, for made stronger it would decide the last waves alone `[A]`.
- **Brittle ice stays brittle while they wear any** `[A]`: plain frost farther on keeps it, and it counts as the work of
  the Băng Giòn that made it. So one of them serves the whole road.
- **Whom a tower aims at** a player may say where the map allows it: nearest to the keep, the strongest, nearest to the
  tower, last of the line ([Q-054](../../questions.md#q-054-may-a-player-say-whom-a-tower-aims-at)).
- **Level 2.3 brings them** `[A]`, after the lab; the owner may choose another ([the levels](#levels)).

### Enemies

| Enemy | What it does | Asks for | Tier |
| --- | --- | --- | --- |
| Walker | Nothing special | any tower | MVP |
| Runner | Fast, weak; frost cannot hold it, nor poison catch it `[A]` | bows | MVP |
| Brute | Slow, strong; costs 3 lives | frost with cannons, poison | MVP |
| Shell | Armour takes a part off every hit | cannons, poison | MVP |
| Ghost | Can be hit only in the light `[A]` | lamps | MVP |
| Healer; one that splits in two | | | NEXT |

An enemy differs by its shape and size first, then by its colour, so it is known at 25 px and without colours. None
flies: a road that some ignore is harder to read `[A]`.

### Bosses

MVP `[A]`: one closes each chapter; NEXT: three in a game with friends. Mẹ Nhầy closes the first and Đá Tảng the
second; the other three come with their levels. The panel names a boss a wave ahead. When it
comes, red arrows run once along its road, and a wide bar stands below the waves until it falls, with a mark where
something will happen. The panel says what it does, not what stops it; the end of a lost game keeps to that too. Mẹ
Nhầy's small ones look like her, with knobs and one eye, so that nobody takes them for walkers, who wear no armour.

| Boss | What it does | Asks for | Lives it costs |
| --- | --- | --- | --- |
| **Mẹ Nhầy** | Calls five small ones at each quarter of its health lost, and when it falls; they wear armour and come close together | cannons where it will fall | 10 |
| **Đá Tảng** | Thick armour; runs once half its health is gone | frost with cannons | 10 |
| **Song Sinh** | Two, on two roads; one that falls alone stands up again after 8 seconds | the same moment in two places | 10 each |
| **Dạ Chúa** | Puts out the lamps near it and stops the towers there for 3.5 seconds | towers farther off, not all in one place | 15 |
| **Vua Gai** | Calls runners, stops towers, then hurries | everything | 20 |

A boss that gets through costs its lives, not the game by itself: alone, one can still win with one lamp. What each asks
for is the talk among friends; no line tells them what to do.

### Light

MVP; in the game since level 3. All numbers `[A]`, tried with bots; the owner's game of level 3 settles them.

- **Only at night.** An enemy outside the light takes 70% of each hit. By day and at dusk everything is lit. Where it
  stands when it is struck counts, not where it was aimed at.
- **Light comes from** lamps and the keep, which lights two cells around it. A tower lights its own cell and no more.
- **The picture tells the truth:** the ground is dark exactly where the rule says so. Choosing a lamp shows the cells it
  will light before it is paid for, and how much road that is dark without it: beside the keep it may be none. An enemy
  in the dark keeps its eyes and its bar, and the bar is hollow, so colour is not the only sign.
- **The hour belongs to the level**, not to the hub's theme: the dark theme changes the frame, no longer the map. The
  wave that brings the night is called so ("Đợt 3 · đêm xuống"), and the first level with a night says once what the
  dark does.
- **The owner on it,** 2026-12-31, after playing: "cơ chế đền tốt, tôi thấy nâng cấp đèn khá dễ" (the lamps work well;
  I find raising them rather easy).
- **Open** `[A]`: whether raising a lamp should cost more; whether lamps matter to people as much as to the bots; in
  snow a lit road alone is only 1.48 times as bright as a dark one (elsewhere 1.7), so look again before the first night
  in snow; the small map stays by day.

### Maps

MVP (REQ-GAMES-021). A map is any land of up to about 700 cells, for friends about 1,150 `[A]`. How its roads run
decides the question it asks: those of the [levels](#levels) and of the lands [for friends](#together) are in their
tables.

- **What can be built on is seen at once:** woods, rocks, hills and houses stand only where nothing can be built.
- **Every map has numbers of its own**, from the lab: the same waves are won by 73 plans of 100 on the first island and
  by none at the river.
- **Later:** open ground, where my towers are the road
  ([Q-038](../../questions.md#q-038-does-thủ-thành-get-open-ground-where-towers-make-the-road)). **Ideas:** two keeps,
  one of which I give up; high ground that reaches farther.

### Levels

MVP (REQ-GAMES-022): sixteen in four chapters, each 8 to 12 waves and 5 to 18 minutes (owner, 2026-12-28: "đa dạng các
map cho người chơi qua chế độ đơn, qua màn, tăng độ khó thử thách", many maps for playing alone, level after level,
harder and more challenging; "5-20p đều hợp lý"). From small to large
([Q-041](../../questions.md#q-041-which-maps-come-first-and-how-large)). In a chapter one level brings the new thing,
two turn it about, and a boss closes; the next chapter starts easier. Chapters 1 and 2 come first; 3 and 4 after the
owner has played them ([Q-044](../../questions.md#q-044-how-many-levels-alone-and-how-do-they-grow-harder)). Names and
order are `[A]`.

| # | Level | Its question | Hour, season | The one new thing |
| --- | --- | --- | --- | --- |
| 1.1 | Đảo nhỏ | where do I start | day, dusk from wave 5 | build, raise, sell; bows and cannons |
| 1.2 | Hồ giữa làng | the shore, or the inside of the turn | day | runners; frost, and cannons that break ice |
| 1.3 | Ngã ba đêm | before two roads join, or after | dusk, night from wave 3 | lamps |
| 1.4 | Vịnh móng ngựa | one road around a bay | dusk | *Mẹ Nhầy* |
| 2.1 | Đồi bậc thang | the inside or the outside of the spiral | dusk, harvest | a land larger than the screen |
| 2.2 | Sông và ba cầu | which bridge first | day, early autumn | three gates, each with its kind; poison |
| 2.3 | Đường tách đôi | the neck, or both arms | day, autumn | a road that splits; last forms |
| 2.4 | Hẻm núi | which cell sees three bends | dusk, late autumn | *Đá Tảng*; all five kinds at once |
| 3.1 | Quần đảo | early on many islands, or late on one | night, autumn | ghosts |
| 3.2 | Bốn cửa | which side do I leave thin | night, autumn | enemies from all around |
| 3.3 | Cầu dài | hardly any room, on one long road | night, late autumn | islets and bridges |
| 3.4 | Hải cảng | the shore, or the hill | night, autumn | *Dạ Chúa* |
| 4.1 | Rừng rậm | 53 free cells: which | dusk, snow | each cell counts |
| 4.2 | Thung lũng dài | where along the road | dusk to night, snow | night falls in the middle |
| 4.3 | Đồng hồ cát | above the neck, or below | day, snow | *Song Sinh* |
| 4.4 | Ngôi sao | five gates, one swirl around the keep | night, snow | everything; *Mẹ Nhầy*, then *Vua Gai* |

A level opens when the one before is won. Towers come with their level and stay; none is bought. Chapters 1 and 2 are in
the game; the lands of 3 and 4 are drawn, and [a recipe](../../guides/recipes/a-new-island.md) makes levels of them.
Where a level comes in before one that somebody has won already, it is open to them, and what they won stays.

- **Before a wave, light arrows show its gates** `[A]`, where a land has more than one, and the wave's card names them.
- **A level says its one new thing once** `[A]`, where one sees it and when it helps: the gates (1.3), a land larger than
  the screen (2.1), poison before the first shells (2.2), Đá Tảng's run (2.4). Nothing is said to who has done it already.

### What brings one back

- **Lamps**, one to three for each level `[A]`: the keep held; no life lost; held at "Khó". MVP.
- **Challenges** (NEXT): a level again under one condition, for a lamp of another colour `[A]`. By the bots these bite:
  one life; no frost; no upgrades, up to chapter 3; a third of the free cells, from chapter 3 on where it can be won. To
  be tried: night from the first wave; wind that puts lamps out; water that rises and takes cells; towers given, not
  chosen. Not "few towers", which changes nothing. "No bows" made it easier with the numbers of before 30 December
  2026; since then bows are needed, so it is to be tried again.
- **Endless** (NEXT): on any land already won. After the tenth wave each is a quarter stronger, with a boss every fifth,
  until the keep falls `[A]`. The best wave is kept on the device for each land, with the version of the rules it was
  made with.
- **Achievements** and **together** (NEXT): below.
- A map for each day (IDEA) would count days, never days in a row (Q-002).

### Achievements

NEXT (REQ-GAMES-024; owner, 2026-12-28: "có thành tựu", with achievements),
[Q-048](../../questions.md#q-048-which-achievements-and-where-do-they-live). Twenty-one `[A]`, each player's own, kept
on the device with the save. One line after the result, never during play. No points, no counting of enemies or days,
none by luck, none that a friend pays for.

| Kind | For |
| --- | --- |
| The way (5) | the first lamp lit; each of the four chapters closed |
| Skill (5) | a chapter without a life lost; a chapter held at "Khó"; Đá Tảng down before two thirds of its road; Song Sinh down within three seconds; Dạ Chúa down and no tower ever put to sleep |
| Challenges (3) | one; all of a chapter; all |
| Together (5) | a tower of mine in each friend's land when we won; a game won at "Khó" with a friend who had not won one there; each of the three lands held; a land for three held by two; a game in which nobody's road let one through |
| Endless (3) | wave 10; 15; 20 |

### Balance

A level goes in when bots of three kinds, weak, ordinary and good, say `[A]`. A machine looks for the enemies' health
that gives the ordinary one its share of wins.

| | Target | On 1 January 2027, on the eight levels and on nine trial lands by day (today: `test/balance.json`) |
| --- | --- | --- |
| The ordinary bot at "Vừa" | from 95 of 100 on 1.1 down to 40 on 4.4, each chapter easier at first than the end of the last one; give or take 10 | 98 to 40 |
| The weak bot at "Dễ" | 85 and more, but for the last chapter | 85 to 94 on the eight levels, with 30 to 50% of the health. Of the lands **3.2 and 3.4 miss it** with 65 and 75 at a quarter of the health, the least that is tried |
| The ordinary bot at "Khó" | 10 to 25, and the good one at least 60 | 15 to 21 and 96 to 100 on the eight levels, but for 2.1: 70, with 121 to 204% of the health; on the lands 10 to 21, the good one 77 and more, but for **3.2: 25** |
| The good bot at "Vừa" | always | 100, but for 3.4: 96 and 3.2: **66** |
| One kind of tower, from 1.2 on | for the ordinary bot at most half as many wins as with all; for the good one none at "Khó" | at most half, but for **2.3, where frost alone wins 46 against 77**; at "Khó" none, but on 2.3 cannons alone 40 and frost alone 20 |
| Every kind of tower | without it the good bot holds a tenth less, and the ordinary one wins a tenth less often | without bows 30% less, without cannons 28%, without frost 25%; the ordinary one keeps 9, 30 and 37 of 100 wins. **Poison:** on 2.2 39% less without it, and 14 wins instead of 79; on 2.4 the ordinary one wins 26 instead of 60, and the good one does as well without. **Lamps on 1.3:** without them the ordinary one wins 65 instead of 79, the good one holds 12% less. **Cannons on 1.4:** without them 44 instead of 72, with bows alone 2; the good one with bows alone 17 |
| Wins without losing a life, last chapter | at most 40 of 100 | 0 to 25 |
| How long a game takes | 5 to 20 minutes at 1× | 5 to 13, but for two small lands: 4.1 and 4.9 |
| Every last form, if they come | worth its price: a good bot with it alone does better than with none | the six of bow and cannon: 8 to 11% more health of the enemies held, give or take 2.5; those of frost 4 to 6%. If only the waves from the seventh on are stronger, cannon and frost forms add 17 to 31%, those of the bow 1 to 3%. None leads on more than 3 of 17 lands, and choosing by the card is not shown to beat choosing blindly |

**A boss costs lives, not the game** `[A]`: one may come through and the game still be won. Of the games the ordinary bot
loses, Mẹ Nhầy came through in 43 of 100 on 1.4, and Đá Tảng in 15 of 100 on 2.4, where more are lost before he comes.

**What "Khó" does not reach** `[A]`: on 2.3 cannons alone still win 40 of 100 for the good bot, and frost alone 20. More
health does not mend it: cannons alone win none only at twice the level's health, where the ordinary bot wins none
either. It needs other waves.

Bots compare; people decide. A level is done when someone has lost it once and wanted to try again. If last forms come,
every level's number is found again with them.

## Camera

MVP (REQ-GAMES-021). The owner chose 52°
([Q-032](../../questions.md#q-032-which-picture-and-camera-does-thủ-thành-take)), and a camera each player moves
(2026-12-28: "đầu tư camera di chuyển được, 3 người tự di chuyển góc nhìn mình đến chỗ mình, và zoom in out": invest in
a camera that moves, each of three players moving their view to their own place, zooming in and out).

- **One finger drags the land; two fingers, or the wheel, zoom** about the point between them. A quick drag glides on a
  little and stops at a touch. It never leaves the land.
- **How near:** from the whole map to a cell of 130 px. A game opens on the player's own land, on a phone with cells of
  54 px `[A]`. A new game first shows the whole land for a second. A map whose cells are 40 px or wider when all of it
  is on the screen opens so, as the first level does `[A]`.
- **A gesture never builds.** A finger that moved 8 px chose nothing.
- **From afar a tap travels.** Where a cell is narrower than 30 px a tap flies there and builds nothing; the next tap
  chooses.
- **Always on the screen:** nearer, farther, the whole map, my land; with the whole map in sight only what still leads
  somewhere, so that nothing is covered `[A]`.
- **By keys,** whatever has the focus: the arrows choose cells, from the middle of the screen on, and the view comes along; W A S D
  move it, + and − zoom, 0 is the whole map, H is home, Esc lets go `[A]`.
- **A small map** at the lower left, when the land is larger than the screen: roads, enemies, towers in their player's
  colour, the part on screen. A touch on it goes there. On a phone it gives way to the panel. With the buttons at the
  block ([Q-049](../../questions.md#q-049-where-do-the-actions-of-a-chosen-cell-stand)) it stands at the upper left,
  under the numbers, as in the last trial `[A]`.
- **Nothing important happens unseen.** An arrow at the edge names it and takes one there: enemies near the keep, a
  friend in trouble, the way home. Nothing else gets an arrow `[A]`.
- **It does not turn by hand** `[A]`: north is the same for everyone, so a friend's "góc trên bên trái" (the upper left
  corner) is the same place for all.
- **By itself it moves only for seconds:** at the start of a level, for the one at the end, at a win or a loss, on the
  way to a place one asked for; and a little way when the buttons of a chosen cell would not fit `[A]`. Any touch ends
  it, and a finger that still lies on the land when it begins holds nothing more; with reduced motion there is none.

## Acting on a cell

REQ-GAMES-025, REQ-GAMES-026. The owner, 2026-12-28: "có thể chọn tile thì show action trên và dưới cái đang chọn đc k,
có thể chọn action r show ra panel option/custom gì đó cũng là dạng mở rộng đc" (when one chooses a tile, could the
actions show above and below what is chosen; could an action then open a panel of options or settings, a form that can
grow). **This section is the base** `[A]`; where the buttons
stand, how often one touches and what the card says are [settings](#settings) of the player.

| Chosen | Above the block | Below it |
| --- | --- | --- |
| A free cell | Cung, Pháo, Băng, each with picture and price | Đèn, Độc, Chuông, once a level has them |
| My tower, level 1 or 2 | "Nâng" (raise) with its price | "Bán" (sell) with what it gives, "Ngắm" (aim), "Chi tiết" (details) |
| My tower, level 3 | "Dạng cuối" (last form) | the same three |
| My tower in its last form | – | the same three |
| A friend's tower | – | "Chi tiết" |

- **The first touch shows, the second does.** Shown are the tower on the block as a pale figure, the road in its reach,
  how much farther an upgrade reaches, and the card. With a mouse pointing shows and one click does it. Selling always
  takes two: "Bán thật?" (really sell?).
- **The card says what one would get:** its name and level, one line on what it does, and three numbers, each beside the
  picture of an enemy. Each says how many of the next wave it is good for at this very cell, beside the towers around
  it: of a crowd, of those with armour, of the large ones. Raising shows the new number and, in the bar below it, what is
  gained.
- **A last form is weighed against the same wave as every card,** the next one, and the sheet says which `[A]`. A loss
  is shown as plainly as a gain, in grey.
- **A last form is seen at work before it is paid for:** between two waves the chosen tower shoots at pale figures on
  the real road, as the form that is looked at. A touch on a form shows it, the amber button takes it. A golden crown
  stands over a tower that can take one and pay for it.
- **Too dear can still be looked at;** the card says how much gold is missing.
- **One panel for whatever needs a choice:** the last forms, the aim, and under "Chi tiết" the plain numbers and what
  comes next. Each later setting of a tower is one more list in it. Upright on a phone it is a sheet at the bottom,
  otherwise a column at the right.
- **Reading costs nothing.** Alone, while a cell is chosen during a wave, time runs at a fifth. Calling a wave lets go
  of the cell, so that the wave does not begin slowly `[A]`. With friends it never slows, since they would wait.
- **The land stays in sight:** what lies under the buttons turns faint, and if they do not fit the map glides a little.
  The card stands above them, below where the land ends or the map would have to go far, beside them on a phone on its
  side. Between the first touch and the second no button moves away from under the finger. Where a glass has no room for
  all of it, the card does without its sentence `[A]`.
- **Selling takes a moment:** two touches within half a second are one that slipped, and only ask `[A]`. The
  second half of a double click, soon and at the same place, builds and raises nothing either `[A]`; a quick press
  elsewhere does what it says.
- **The card says what a tower does here, not which one is best:** for a whole game the rows are no measure.
- **After building the buttons close, after raising they stay.** The block itself, a touch elsewhere or Esc lets go. Moved
  far away by the player, the buttons wait: a touch on the block brings them back `[A]`.

## Screens

**The HUD is wholly the game's own, and fits it** (REQ-GAMES-031; owner, 2026-12-30: "tôi muốn HUD sẽ hoàn toàn do game
và phù hợp với game nhé", I want the HUD to be wholly the game's and to fit the game). [The
design](../../research/2026-12-30-a-hud-of-its-own.md) is accepted
([Q-060](../../questions.md#q-060-who-holds-the-screen-while-a-game-is-played) to
[Q-069](../../questions.md#q-069-which-look-does-the-hud-take)):

- **The game holds the whole screen** from the moment it is ready until it says that the player leaves.
- **Three.js draws it over real buttons one does not see,** so keys and screen readers go on working.
- **Soft and modern:** tiles of the map with their corners worn round, plates with round ends, soft shadows, one round
  typeface. No bevel, no rim, no thick edge. The one thing to do next is amber.
- **What is pressed gives way** under the finger and swings back; nothing is laid over it, by the game or the browser.
- **Three palettes,** "Sữa" (milk; the default), "Kính đêm" (night glass) and "Kẹo" (candy), a [setting](#settings).
- **It takes its size from the glass,** and everything on it has [one of six
  places](../../questions.md#q-068-where-does-each-thing-of-the-hud-stand).
- **The first opening goes straight into level 1;** from then on one meets the title, with "Chơi tiếp" (go on).
- **Levels are islands in one sea,** each the land itself in its season and at its hour: by night its lanterns burn. The
  name stands in the sea under it, with a small light for each lamp; only the chosen one has a plate. A line of light
  goes from island to island as far as one has come, and what is closed lies in drifting mist. The plate has one size for
  all islands, so what one presses stays under the finger; that of a closed island says there what opens it. A drag may
  begin on a name. If the other islands have
  not come yet, the title says so in one line and the first level can be played; no game under way and no lamp is lost.
- **From screen to screen the view travels:** down from the title to its land; through a soft cloud, in the light of
  where one goes, between islands, title and another land. If what comes is not built 0.4 s after the cloud has closed,
  lamps light one by one and say that one waits.
- **The title lives:** its view drifts, clouds pass, and in 90 seconds day turns to dusk, to a night with lamps and to a
  clear morning. Each night ends in the next season of the year, from the level's own; a level of the evening is in its
  night after a quarter of a minute. With reduced motion it stands still at its level's hour.
- **The pause is a honeycomb** around "Tiếp tục" (go on): new game, settings, leave, sound, islands and "Mời bạn" (invite,
  ADR-0024), which the title has too. A touch outside clears it,
  and one can look and build while time stands. A new game asks once more first: "Bỏ ván này?" (drop this game?) `[A]`.
- **Held upright or sideways** `[A]`: every place has its spot for both, so the game no longer asks for one of them.
- **A line that says a wave is over** goes after six seconds `[A]`.

What is on each screen stays as below.

| Screen | On it, most important first |
| --- | --- |
| Levels | The next level to play; lamps won; levels still closed, with what opens them |
| Playing | Lives, gold, wave; the map; the coming wave; at a chosen cell its buttons and its card `[A]` |
| – the coming wave | Each kind of enemy with its picture, how many, and one line on what it is good at; the button that starts |
| – a chosen cell | [Acting on a cell](#acting-on-a-cell) `[A]`. With the setting "Đáy màn" (lower edge) the same buttons and the same card stand at the lower edge, far from the block |
| – the panel | One, for last forms, aim and details `[A]` |
| Result | Won or lost; lamps; at most three kinds of those who got through, the costliest first, and what stops them; what each kind of tower did; the next step |
| Together | [Below](#together) |

- **On a computer** the panel stands at the right and the map takes the rest.
- **Settings of the game's own** are [below](#settings). Sound, vibration, theme and language are the platform's.
- **The first level teaches by doing:** one line at a time, on the map, gone when it is done. No slides.

| | Touch | Mouse | Keys |
| --- | --- | --- | --- |
| Choose a cell | tap | click | arrows |
| Build, raise `[A]` | its button, then once more | point at its button, click | its number, then once more |
| Sell `[A]` | its button, then once more | its button, two clicks | its number, then once more |
| Choose in the panel `[A]` | the option, then the button that names it | the same | its number, Enter |
| Let go | tap the block again, or elsewhere | the same | Esc, one step at a time |
| Start the wave | the button | the button | space |
| Pause, speed | the buttons | the buttons | P, F |
| Nearer, farther, move | two fingers, one finger, the buttons | wheel, drag | + and −, Shift with arrows, H for my land |

The numbers 1 to 9 count the buttons in their order. The rows with `[A]` are the base of
[Q-050](../../questions.md#q-050-how-does-one-act), and the same wherever the buttons stand.

**For everyone:** touch targets of 44 px and more; nothing told by colour alone; text at 4.5:1; reduced motion; every
order from the keyboard; what happens is said in words for a screen reader.

## Settings

REQ-GAMES-028. The owner, 2026-12-29: "các lựa chọn A B C D E F bạn suy nghĩ cho thành dạng có thể setting config thoe
user theo map tùy đc nha" (make the choices A to F into settings, by player and by map). Who sets which, the bases and
the added ones are the master's `[A]`. The test: **what changes how a game turns out is the map's; everything else is
the player's.**

| Setting | Whose | Base | Else |
| --- | --- | --- | --- |
| Nút ở đâu (where the buttons stand; A) | player | above and below the block | read above, press below; around it; at the lower edge |
| Xây và nâng (how many touches; B) | player | two: see, then do | one: at once. Selling always takes two |
| Đang đọc thì giặc đi chậm (time slows while reading; B) | player | yes, alone only | no |
| Thẻ tháp (what the card says; C) | player | how many it fells here | plain numbers; one sentence |
| Số sát thương (numbers over enemies) | player | added up; on a weak device only the falls | every hit; only the falls; off |
| Bảng sức đánh (the meter) | player | small | open; only after each wave; off |
| Hình (the picture) | player, for touch and mouse apart | what the device can do | fine; simple |
| Tông màu (the palette of the HUD) | player | Sữa | Kính đêm; Kẹo |
| Cỡ nút và chữ (size of buttons and letters) | player, for touch and mouse apart | by the glass | small; large |
| Nhạc (how loud the music is) | player, for touch and mouse apart | off (owner, 2026-12-30) | quiet; medium; loud |
| Dạng cuối (last forms; D) | map | three | two; none |
| Mỗi dạng mấy tháp (how many towers of each; E) | map | one for each player | as many as one pays for |
| Chọn tháp ngắm con nào (choosing the aim; F) | map | yes | no |

- **A player's setting** holds for every map, or, with "Chỉ map này" (only this map), for the one being played. It
  can be changed at any time, also in the middle of a wave, and the next touch follows it. With friends each has their
  own.
- **The map's** are chosen before the game starts, by whoever opens it, under Cài đặt, "Luật của ván" (the rules of the
  game), which is there only where the map leaves something open. What is chosen holds at once if nothing was done in the
  game yet, and from the next game on that map otherwise; a game under way keeps its own. The sheet says which.
- **With other rules than the map's own** the game is "Chơi tự do" (free play) and gives no lamps
  ([Q-055](../../questions.md#q-055-does-a-game-with-other-rules-than-the-maps-give-lamps)).
- **"Về như cũ"** (back as it was) sets all of a player's back to the base.

## Numbers and the meter

REQ-GAMES-029. The owner, 2026-12-29: "nghiên cứu về cơ chế show damge khi gây sát thương cho quái (có thể bật tắt cho
cấu hình yếu), giải pháp show DPS cho tháp/player ... tăng tính chi tiết và thú vị" (research how to show damage on
enemies, which a weak machine can switch off, and how to show DPS for towers and players, for more detail and more fun).
How much of it is open at first is settled in
[Q-056](../../questions.md#q-056-how-much-of-the-numbers-does-one-see-before-touching-a-setting); the rest is a proposal
`[A]`.

**Over an enemy** a number rises and fades, in the colour of the tower. Small and grey: armour took more than half.
Violet: brittle ice added to it. Larger: the blow that fell it. Blows within half a second are one number, and less than
4 waits for the next. Zoomed far out only the falls show, and so they do with the picture of a weak device, until the
player chooses otherwise. With reduced motion the numbers stay where they are.

| Where | When | What |
| --- | --- | --- |
| A tower's card and "Chi tiết" | always | its damage a second now, in this wave and in the whole game; how many it felled; for frost the seconds it held enemies |
| The small meter | while a wave runs | one's own damage a second, over the last 5 seconds |
| The list, one touch away | the same | "Người", from the second player on: each player, frost's holding in a row of its own. "Tháp": one's towers, the strongest first; a touch flies to it |
| One line in the panel of the coming wave | between waves | what one dealt in the last wave, and how many got through |
| The result | at the end, unless the meter is off | damage of each wave in columns, by kind of tower, with each kind's sum; one good thing about each player: what that player did most of, helping other towers, slowing enemies or felling them |

- **Frost gets its due:** what a blow gains because its target walks in frost counts for the frost tower whose ice it
  is, and the card says so. If that tower was sold, it stays in the wave's book of its player. Holding is shown beside
  damage, never turned into it.
- **For joy and for understanding, not for reward:** no gold, lamp or achievement comes from these figures. Nobody is
  marked last, and the list keeps the order of the seats.
- **Everybody sees the same figures,** and a saved game keeps them.

## Picture

The owner's choice, 2026-12-28 ([Q-032](../../questions.md#q-032-which-picture-and-camera-does-thủ-thành-take)): the
night with lamps, kept by day and in variants.

- **Autumn has four dresses** `[A]`: early (2.2), harvest (2.1, its terraces green at the foot and ripe at the top), the
  middle in amber (2.3), and late, with heather rock and red maples (2.4).
- **One style, many hours:** deep colours, long shadows, and lamps that light the stone and the road. Day, dusk and
  night, and green, autumn and snow, dress the same land; the shapes stay the same. A season comes with its level.
- **Models** come from one family, whoever makes them, and pass through the hour's one rule of colour, so all stand in
  the same light. Whose they are is [Q-036](../../questions.md#q-036-whose-models-does-thủ-thành-use).
- **Movement says what happens** (MVP): enemies walk and fall, a cannon recoils and the other towers dip, a slowed enemy
  wears ice, a tower rises when built. Where a shot lands a ring of light shows how far it hits; who is struck is bright
  for a moment. Small, short, and still with reduced motion; the ice stays, for it says something.
- **The chosen block:** the whole block rises and lights up with a bright rim, and what stands on it rises too
  (owner, 2026-12-28: "highlighed cái cục đó luôn", light up the whole block;
  [Q-043](../../questions.md#q-043-how-are-borders-and-the-chosen-block-drawn)). Its colour says what can be done, never
  whose it is: amber, build here; blue-grey, not enough gold; red with a short shake, not here; white, my tower; pale
  blue, a friend's. The road within a tower's reach lights up. With reduced motion it neither moves nor shakes.
- **Whose land** (NEXT, together): a glowing line on the ground, each side in its player's colour and glowing
  inward; two flags where a road crosses it. While one builds, other lands turn dim and one's own free cells a little
  lighter. The line grows with the distance, so it is as clear from afar.
- **The frame** around the map is dark in every hour, with the lamps' amber for the button that goes on.

## Sound

MVP; all of it off with the platform's one switch.

| When | Sound |
| --- | --- |
| A tower shoots, a shot lands | One of three takes for each kind, quiet; many at once are heard as a few, and what is outside the glass from afar |
| Ice breaks, a blow glances off armour | Glass; a small ring of metal |
| An enemy falls, one gets through | Soft; low and clear |
| Build, raise, sell, refused | Short, each its own |
| A button of the HUD, a chosen block of land | Soft, under everything else: a touch of wood, grass that gives way |
| Wave starts, is cleared; night falls; won, lost | A few notes on one bell |
| Behind it, for who turns it on | One quiet loop for each hour, fetched the first time it is heard ([ADR-0019](../../decisions/0019-files-a-game-fetches-when-wanted.md)); later wind and crickets by night; music and effects have their own volume |

Nothing is said by sound alone.

## Together

NEXT, REQ-GAMES-019, two or three players ([Q-037](../../questions.md#q-037-two-to-three-players-or-up-to-four)), on
large fixed lands made for three (owner, 2026-12-28: "các màn thật sự to cố định chia rõ vùng", truly large fixed levels
with clear lands). The room is [ADR-0015](../../decisions/0015-rooms-that-only-order.md).

| The lands `[A]` | Cells | Own roads | The bosses' road | Common |
| --- | --- | --- | --- | --- |
| **Ba vương quốc** | 1,126 | end in the next friend's land | once round through all three | the middle |
| **Ba dải sông** | 1,086 | the longest crosses both rivers | that one | the ground before the keep |
| **Ba đảo một ngọn đèn** | 945 | end on the middle island | over the bridges, island to island | the middle island |

| | |
| --- | --- |
| Land | One each with two gates, and a common one around the keep |
| The road | Joins in one's own land; its end lies in the next friend's or in the common one ([Q-039](../../questions.md#q-039-does-the-road-in-co-op-cross-a-friends-land)), so whom I let through is somebody's |
| The bosses' road | One, through every land: nobody holds it alone `[A]` |
| A friend is missing | Their land is common (owner, 2026-12-28: "vào trận thiếu người thì vùng đó thành vung chung"). Its gates stay open, what it would have started with is shared out `[A]`, and the enemies have 0.9 of their health for two players, 0.7 for one ([Q-045](../../questions.md#q-045-what-becomes-of-the-land-of-a-friend-who-is-missing)) |
| Someone drops | The same from the next wave on. Their towers and their gold stay theirs, and so does the land once they are back `[A]` |
| Money | Of each fallen enemy's gold half to all alike, half by damage done; each wave pays all the same ([Q-046](../../questions.md#q-046-how-do-friends-share-the-gold)). How much there is in all is a number of the level. No gifts at first |
| In a friend's land | Up to 3 towers of mine in each; they stay mine. In the common one as many as I pay for |
| Last forms | Each player's own, wherever the tower stands; how many of each is the map's [setting](#settings) |
| Lives | Shared, 20 for each player |
| How long | Twelve waves with a boss at 5, 9 and 12; or endless, with a boss every fifth ([Q-047](../../questions.md#q-047-how-long-and-how-hard-is-a-game-with-friends)) |
| How hard | "Vừa", "Khó" or "Rất khó", chosen by who opens the room `[A]` ([Q-040](../../questions.md#q-040-how-often-may-one-weak-player-cost-the-game), Q-047) |
| Starting a wave, speed | When all say ready; the slowest speed asked for |
| Pause | Anyone, for all; the panel says who `[A]` |
| Whose is it | [Borders](#picture); the colour of the roof, base and flag, and a sign besides |
| Talking | Three set words, "Cần giúp", "Nhìn đây", "Tuyệt!", shown where they are meant. No free text (vision) |
| Roles | Each player has two of the three first towers: a challenge, LATER `[A]` |

- **Coming in** `[A]`: "Cùng bạn" opens a room and gives a link and a short code; a friend who is in Tò He opens it and
  sits down. No strangers, no waiting list.
- **What each sees:** the same land, north up, and where they want to look. A game opens on one's own land; a tap on a
  friend's name goes to theirs.
- **Trouble is seen early:** the name of a friend with many enemies in their land turns red, and an arrow points there,
  soon enough to build a tower.
- **The result** says where the enemies came through, and how many each stopped for a friend; never who is to blame
  `[A]`.
- **The level's numbers follow how many play**, by the same lab with a bot for each. Targets `[A]`, wins of 100:

  | | Vừa | Khó | Rất khó |
  | --- | --- | --- | --- |
  | three good players | always | 90 and more | 50 to 90 |
  | two good and a weak one, who help | 80 and more | 50 to 60 | at most 25 |
  | the same, each for themselves | at most 70 | at most 25 | – |
  | three ordinary ones, who help | 40 to 55 | at most 20 | – |

## Budgets

Target `[A]`; the reference weak phone on 2026-12-30, twenty minutes on the valley (658 cells, by day); all else as it
was measured on 2026-12-29, lands with 40 towers and 150 enemies on a 360 px phone's screen, whole and near, with cells
of 54 px on the longest road; and the trials of 2026-12-28 with free models on maps larger than the screen.

| | Target | Today | Tried |
| --- | --- | --- | --- |
| Script before the first picture, by `gzip -9` | 220 kB gz | 212.2 | 212 |
| Script beside and after it | – | 81: what reads the models 21, all screens after the first with the small map, a tower's panel, what it is worth and the ways between screens 32, damage and its figures 9, the last forms 6, for a level that has them, the sound 4, what moves the title 3, what shows a night 3, the levels after the first 3 | – |
| Models | 500 kB gz | 233: land and towers 152, four monsters 58, two bosses 23, near and far; a level asks only for those it has; 407 from a server that does not pack them, as ours | 360 for land and towers, near and far; 121 for five monsters and three bosses |
| Sound | 1.5 MB | 1.33: all short sounds 0.26, for everybody; three loops of music 1.07, only for who turns the music on, one at a time | – |
| Fonts | 70 kB | 46 | 67 |
| What the HUD hides of 412 × 763 | 20% before a wave, 26% with everything | 20%, and 22% while the first line says what to do; at most 26% | 18%; 25% |
| Largest map | 700 cells; 1,150 for friends | 77 in the game, 658 drawn | 658; 1,126 |
| To open a map, files there, CPU 6 times slower | 3 s | 0.2 to 0.3 s on that phone, for the land alone | 2.7 s; 3.6 to 4.0 for friends, a sixth to a quarter of it work the game will not do |
| Draw calls | 60; 70 for the whole of a land for friends | at most 45 on the title, 13 on the islands; 28 for the first level, 44 for the fourth with its boss, up to 57 for a land with a boss in the crowd, 27 to 38 near; **40 to 89** in the one picture that draws the shadows again: after something is built, or when the view has gone far | 25 to 34 near, 38 to 64 for the whole map |
| Triangles, 150 enemies, shadows included | 350,000 | 116,000 to 223,000 whole, 127,000 to 254,000 near; in the picture that draws the shadows again at most 291,000 whole and 335,000 near. With bosses in the crowd at most 338,000. But **439,000** on the largest at the width where near shapes begin | 103,000 to 295,000 |
| Script time of a picture, CPU 6 times slower, 95% | 30 ms | with 40 towers firing at once 14 to 17 in the middle of 15 pictures, 26 to 31 the slowest. In the last wave of level 4, with its boss, 46 enemies and 14 towers on the whole land and the HUD, 23, as on level 3 with as many (24); **not counted:** a word new to the HUD sends its whole sheet of letters to the graphics card, 122 to 135 where that is done in software | 24 to 51, not tuned |
| Pictures a second on the reference weak phone (Galaxy A55) | 60, never under 30 | 60 for 20 minutes, no slower when warm; without the HUD, sound and effects, which are still to come. Two gaps of seconds, [not from drawing](../../research/2026-12-30-a-hud-before-code.md#1-the-phone) `[A]` | – |
| Save | 48 of 64 KiB | about 5 kB; 40 kB in the last wave of 2.4 with a tower on every free cell | – |
| Cell one builds on, at the start, 360 px phone | 44 px | 44 | 54 |

## Not in this game

Ads, energy, purchases, a second currency, rewards for coming back each day in a row, play against each other, free
text, a race to tap fast.

## Requirements

REQ-GAMES-018, REQ-GAMES-019, REQ-GAMES-020, REQ-GAMES-021, REQ-GAMES-022, REQ-GAMES-023, REQ-GAMES-024, REQ-GAMES-025,
REQ-GAMES-026, REQ-GAMES-027, REQ-GAMES-028, REQ-GAMES-029, REQ-GAMES-030, REQ-GAMES-031, REQ-GAMES-017, REQ-GAMES-012.

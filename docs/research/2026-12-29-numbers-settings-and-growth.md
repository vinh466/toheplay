---
id: RES-2026-12-29-numbers-settings-and-growth
title: Damage numbers, a meter, settings by player and by map, and how the game and the server grow
status: draft
date: 2026-12-29
sources:
  - docs/research/2026-12-29-acting-on-a-cell-and-last-forms.md
  - docs/research/2026-12-28-large-maps-and-co-op.md
  - docs/decisions/0002-architecture-backbone.md
  - docs/decisions/0014-a-frame-for-many-games.md
  - docs/decisions/0015-rooms-that-only-order.md
---

# Damage numbers, a meter, settings, and how the game and the server grow

- **Depth:** R3. The throwaway world and rules of the [last round](2026-12-29-acting-on-a-cell-and-last-forms.md), grown
  in a scratch folder, a throwaway Studio and a throwaway relay of orders; nothing of it is in the product. **Tried**
  was run here; **read** is from the page it links to, opened on 2026-12-29; **excerpt** is what a search said of a page
  that was not opened, or that refuses to be read by a program.
- **Asked for:** the owner, 2026-12-29, in chat: "xem demo rất tốt nha, các lựa chọn A B C D E F bạn suy nghĩ cho thành
  dạng có thể setting config thoe user theo map tùy đc nha, tiếp theo là nghiên cứu về cơ chế show damge khi gây sát
  thương cho quái (có thể bật tắt cho cấu hình yếu), giải pháp show DPS cho tháp/player ... tăng tính chi tiết và thú vị
  xong ý trên thì tôi nghĩ đủ cho MVP r, branstorming và cho tôi kế hoạch impl , thiết kế phần mềm, kiến trúc để mở rộng
  tốt nha, có thẻ có cả studio, tập trung server, mở rộng ngang dọc được, ..." (the demo is very good; make the choices
  A to F into settings, by player and by map; then research how to show damage on enemies, which a weak machine can
  switch off, and how to show DPS for towers and players, for more detail and more fun; after that I think it is enough
  for the MVP: brainstorm and give me a plan to build it, a software design, an architecture that grows well, perhaps
  with a studio, centred on the server, growing sideways and in depth).

**In one line** `[A]`: whatever changes how a game turns out belongs to the map, everything else to the player; one
event carries every hit, so numbers are only a picture and the tallies are part of the game; and levels become checked
files that a Studio writes, the server keeps and every phone plays.

**Not known:** no phone, no real Safari, no person, no friend at the other end. This machine drew without a graphics
card during these trials, so **no figure here says how many pictures a second a phone gets**; only the work of the
script was timed. It also carried a load of 40 to 110 from other jobs, so server figures are on the slow side.

## 1. Settings: whose is each?

One question sorts them `[A]`: **does it change how a game turns out?** If yes it is a **rule**: the map says what holds
and what may be chosen, before the game starts, the same for everybody in it. If no it is a **preference**: each
player's own, at any time, for every map or for one map only.

**Tried:** all six choices of the last round and three new ones, in one list that the drawer, the store and the rules
read. A new setting is one line of data. Checked with real touches in Chromium and WebKit: one touch or two, three kinds
of card, "only this map" that does not leak to another, kept after closing, rules a map has locked, and a changed rule
that starts a new game.

**Found on the way:** the first level needs its rules locked, or a beginner meets last forms before raising a tower. And
a rule changed by the player makes the level's strength wrong: it was found by bots with the map's own rules.

## 2. Numbers over enemies

**What others found:** Diablo 4 first had numbers on or off, and later had to give finer choices, which players welcomed
([mein-mmo](https://mein-mmo.de/en/diablo-4-in-the-long-run-the-most-important-feature-a-small-change-in-season-5-brings-great-joy,1161471),
read). Vampire Survivors has a switch for them ([wiki](https://vampire.survivors.wiki/w/Options), read). Players of Last
Epoch ask for sums instead of single hits
([forum](https://forum.lastepoch.com/t/floating-damage-numbers-added-up-dmg/66016), read). For drawing, people who build
on Three.js advise digits from one picture and one instanced mesh
([forum](https://discourse.threejs.org/t/instanced-labels-with-troika-three-text/72117), excerpt). **Not found:**
whether Bloons TD 6, Kingdom Rush, Arknights, GemCraft or Legion TD 2 show numbers.

**How many there are** (good bots, all levels of the lab):

| | Hits a second, busy moments | Most | Numbers standing at once |
| --- | --- | --- | --- |
| Alone | 11 to 14 | 22 | 7 to 12 |
| Three friends, the whole land | 36 to 44 | 73 | 25 to 35 |
| Only blows that fell an enemy | – | – | 2 to 5 |

**What they cost** (script time of one picture with 12 new hits, CPU 6 times slower): one instanced draw 0.1 to 0.2 ms;
one page element for each number 53 to 62 ms. So they are drawn in the scene, never in the page.

**Which kind:** the same moment was drawn four ways. Every hit by itself read "116" where 16 stood over 16; added up
within a third of a second it read 32. So adding up is the default.

## 3. A meter

**What others found:**

- **A meter that forgets support does harm:** a specialisation of World of Warcraft that made others stronger was left
  out of groups for its low damage ([PC
  Gamer](https://www.pcgamer.com/wows-new-specialisation-deals-damage-by-buffing-everyone-else-so-of-course-its-getting-booted-from-groups-for-low-dps),
  excerpt). FFLogs gives the extra part of a hit to whoever made it larger ([its rule](https://fflogs.com/help/rdps),
  excerpt). Teamfight Tactics lists shielding and healing beside damage after each round ([patch
  notes](https://teamfighttactics.leagueoflegends.com/en-us/news/game-updates/teamfight-tactics-patch-10-20-notes/),
  read).
- **What is counted is what gets played for:** Overwatch took away a medal for the fewest deaths because players hid to
  win it ([power up!](https://powerupgaming.co.uk/?p=21008), read).
- **Live or after the round?** No source compares them.

**Tried:** the tallies live in the state, for each wave and player, so a saved game keeps them and every phone shows the
same. Counting costs at most 15% of the rules' time and 4 kB of state; with it switched off the copy plays the old games
step for step. The live list takes 6 to 8 ms, eight times a second, with the CPU 6 times slower. Frost has a row of its
own, seconds of enemies held; the extra damage of brittle ice counts for the frost tower.

## 4. A Studio

**What others found:** Super Mario Maker takes a course only from someone who finished it
([Den of Geek](https://www.denofgeek.com/?p=86043), read); so does Bloons TD 6
([wiki](https://www.bloonswiki.com/Map_Editor), excerpt). Balancing with simulated players helps, but "final human
evaluation still remains essential" ([arXiv](https://arxiv.org/html/2407.11396v1), read). New settings should load for
the next start and never change what a person is using, with defaults inside the app
([Firebase](https://firebase.google.com/docs/remote-config/loading), read).

**Tried:** a Studio in one page, with the game's own renderer, rules and bots. Drag a road point or a gate, brush land
and sea, set waves and rules, let machines play, export, import, play.

| What | Measured |
| --- | --- |
| All twenty lands of the last round read out as data and built again | the same cells, roads and size |
| A dragged point, until the new land stands (200 cells) | 72 ms; 135 to 172 with the machine loaded |
| The largest land, 1,126 cells | 0.4 to 0.7 s |
| 30 games by machines, in workers | 1.0 to 2.2 s |
| Finding the strength at which an ordinary player wins as often as asked | 3 to 18 s, right to about 4 points |
| 30 games of three players on a large land, one thread | 28 to 38 s |
| A level as a file | 5 to 33 kB; 1.4 to 6 kB packed |
| Written out and read in again | same name by content, same game, in the browser and in Node |

It ran in Chromium and opened, played by machines, in WebKit. **What stood in the way:** land and heights were
functions, not data; one file changed global numbers when it was loaded; the scene keeps some values for the whole page,
so two lands cannot stand side by side; and the tool that makes land knew about waves.

## 5. The server

| What | Measured | Means |
| --- | --- | --- |
| Playing a whole game of three (15 to 19 minutes) in Node | 0.5 to 0.7 s | a server can check a result after the game cheaply |
| The same, alone | 0.02 to 0.1 s | |
| Passing orders on, 100 rooms, 300 players | 23% of one core; 99 of 100 gaps between turns at most 150 ms, where 100 is meant | |
| 400 rooms, 1,200 players | 54% of one core, 92 MB; at most 175 ms | far more than friends of friends need |
| 1,200 rooms | did not connect here | **not a limit found, not measured** |

The relay was plain `ws`, the database left out, all on one machine. **What others found:** one room lives in one
process, and growing is sending people to the right one ([Colyseus](https://docs.colyseus.io/scalability), read;
[Hocuspocus](https://tiptap.dev/docs/hocuspocus/guides/scalability), read). Notifications of Postgres do not scale with
many writers ([Recall.ai](https://www.recall.ai/blog/postgres-listen-notify-does-not-scale), read). Plain `ws` is far
from its limits at our size
([Evil Martians](https://evilmartians.com/chronicles/choose-your-fighter-benchmarking-5-websocket-servers-for-nodejs),
read).

## 6. What it means

- The game: [settings](../product/games/hex-defense.md#settings), [numbers and
  meter](../product/games/hex-defense.md#numbers-and-the-meter), and [how they are
  built](../architecture/hex-defense.md#14-settings-hits-and-tallies).
- Levels as files, the Studio, and where the server keeps them: [the design](../architecture/packs-and-studio.md),
  proposed in [ADR-0016](../decisions/0016-levels-as-packs-and-a-studio.md).
- How the server grows and vouches for a result: proposed in
  [ADR-0017](../decisions/0017-grow-by-roles-and-rooms.md).
- What the owner decides: [Q-055 to Q-059](../questions.md#q-055-does-a-game-with-other-rules-than-the-maps-give-lamps).

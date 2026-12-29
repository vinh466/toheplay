---
id: RES-2026-12-28-large-maps-and-co-op
title: A world larger than the screen, and co-op that leans on one another
status: draft
date: 2026-12-28
sources:
  - docs/research/2026-12-28-hex-defense-deep-dive.md
  - docs/research/2026-12-28-co-op-zones.md
  - docs/product/games/hex-defense.md
---

# A world larger than the screen, and co-op that leans on one another

- **Depth:** R3. A throwaway world and a co-op lab in a scratch folder, both on the game's real rules; nothing of it is
  in the product. **Tried** was run here; **read** is from the page it links to, opened on 2026-12-28; other links are
  search summaries.
- **Asked for:** the owner, 2026-12-28, in chat: "về kỹ thuật tôi muốn đầu tư luôn vào dựng full render bằng therejs (và
  các package sẳn nếu bạn thấy cần), đầu tư camera di chuyển được, 3 người tự di chuyển góc nhìn mình đến chỗ mình, và
  zoom in out, như v hỗ trợ map nhìu dạng hơn to nhỏ nhìu kiểu thử thách, về coop sẽ mang tính phối hợp và năng lực của
  đồng đội hơn, chấp nhận 1 người gà kéo trậnn thua bạn nghĩ sao" (I want to invest now in the full render with
  Three.js, with ready-made packages where you see a need; in a camera that moves, three players each moving their own
  view to their own place, zooming in and out; so that maps of more shapes, large and small, and many kinds of challenge
  are possible; co-op should rest more on working together and on what each teammate can do, and one weak player may
  lose the game for all; what do you think?).
- "Full render" is read as the whole 3D world on Three.js, larger than the screen. Panels and words stay HTML `[A]`.

**In one line:** yes to all three. Six maps from 135 to 672 cells run on one engine and cost nearly the same to draw,
since only what is seen is drawn; no new package is needed for it. Co-op becomes a matter of working together once the
road runs through a friend's land.

**It turns round** four conclusions of the [deep dive](2026-12-28-hex-defense-deep-dive.md), all drawn for a map that
fits one screen: the whole map must fit; no minimap; no culling and no simpler far models; each land kept to itself.

**Not known:** no phone, no real Safari, no person playing, no network with this map. Graphics are drawn in software
here, so the pictures a second say nothing; only counts and script time do. "6 times slower" is Chromium with the CPU
slowed.

## 1. The world that was tried

| Map | Cells | Roads, in cells | Triangles, near / far models | Drawn whole, 960 × 640: calls, triangles |
| --- | --- | --- | --- | --- |
| Small island | 135 | 24 | 27k / 13k | 28, 55k |
| Archipelago, joined by bridges | 370 | 28, 26, 28 | 72k / 35k | 41, 64k |
| Terraced hill, the road spirals up | 440 | 59 | 98k / 42k | 35, 134k |
| River with three bridges | 496 | 21, 21, 22 | 150k / 59k | 39, 88k |
| Three houses, one keep (three players) | 561 | 31 or 32, six of them | 106k / 46k | 41, 82k |
| Long valley | 672 | 70, 23, 47 | 196k / 80k | 48, 106k |

- **A map is a short sketch:** its outline, its heights, its roads as a few points, where woods grow. A program makes
  the cells: it tidies the coast, lays roads, rivers and bridges, puts slopes on straight road cells, and fills in
  woods, hills and houses only where nothing could be built.
- **For three players** one third is made and turned by 120° twice, so every land and every road is the same.
- **One small picture holds every colour.** A corner names a column of a 128 × 32 picture; the hour, the season and the
  player's colour change that picture, not the corners. Three hours times three seasons cost no memory and no loading.
- **Lamplight is a picture too:** 256 × 256 dots seen from above. A hundred lamps are one small draw, and land, water
  and towers all read it.
- **To load:** 118 of KayKit's pieces, each near and far, 360 kB gz; five monsters 75 kB gz. Once its files are there,
  the largest map opens in 0.6 s, and in 2.4 s with the CPU 6 times slower.

## 2. What a picture costs

A phone's screen, 360 × 640, CPU 6 times slower, the camera moving. The last column is the script time of a picture,
middle and 95%.

| Scene | Calls | Triangles, shadows included | Script, ms |
| --- | --- | --- | --- |
| Small island, near, 150 enemies | 25 | 222k | 19 / 27 |
| Long valley, near, 147 enemies | 28 | 273k | 22 / 33 |
| Long valley, whole, 147 enemies | 44 | 264k | 18 / 24 |
| Three houses, near, 149 enemies | 26 | 195k | 24 / 33 |
| Three houses at night, near, 149 enemies | 26 | 196k | 23 / 33 |
| Three houses, whole, 149 enemies | 38 | 258k | 22 / 37 |
| Long valley, near, *nothing left out* | 52 | 373k | 24 / 53 |
| Long valley, near, *shadows drawn again every picture* | 48 | 403k | 25 / 45 |
| Long valley, whole, *no far models* | 45 | 390k | 18 / 28 |

- **The size of the map hardly matters:** five times the cells cost 3 ms and a quarter more triangles.
- **Each of three savings takes off a quarter to a third of the triangles:** leaving out what is off the screen; simpler
  models when zoomed out; shadows drawn again only when the view leaves their square, a tower is built or the hour
  turns.
- **Not yet within the target** of 30 ms at 95%: near on the two large maps it is 3 ms over, and 7 ms with all three
  houses on the screen. Nothing was tuned. Each row rests on 18 to 32 pictures, so this column is rough.
- **The trial measures a phone by itself:** one file with a button, "Đo máy này", that flies a fixed tour and gives a
  text to copy.

## 3. Four ways to draw the land

The long valley, 1,359 pieces of 68 kinds, land only, near models, CPU 6 times slower.

| | Calls, near / whole | Triangles, near / whole | Script, ms (middle / 95%), near | On the graphics card | To build |
| --- | --- | --- | --- | --- | --- |
| Merged, in squares of about 45 cells | 13 / 31 | 108k / 193k | 5.8 / 12 | 4.8 MB | 164 ms |
| Three.js `InstancedMesh`, one for each kind | 57 / 68 | 212k / 232k | 5.1 / 17 | 0.6 MB | 15 ms |
| Three.js `BatchedMesh` | 1 / 1 | 46k / 226k | 5.4 / 12 | 0.6 MB | 16 ms |
| `@three.ez/instanced-mesh` 0.3.16 (17 kB gz) | 55 / 68 | 187k / 233k | 16 / 104 | 0.6 MB | 35 ms |

- **Merged squares for the land, instances for all that moves** `[A]`. It works the same in every browser, and lets a
  wall between two cells be dropped and each cell have its own shade.
- `BatchedMesh` counts best. It needs `WEBGL_multi_draw`, which [Firefox does not
  have](https://web-platform-dx.github.io/web-features-explorer/features/webgl-multi-draw); without it Three.js 0.188
  draws piece by piece (read in its source), up to 1,359 calls. Worth a second trial on real phones if maps grow past
  the largest here.
- The package was three times slower here. No package for drawing.

## 4. The camera

The same fingers on three cameras, 390 × 700.

| | Adds, gz | Ground slips from under the finger, during / once still | Pinch and wheel slip |
| --- | --- | --- | --- |
| Our own | 1.4 kB | 11 px / 11 px: the 8 px that tell a drag from a tap | 0 / 2 px |
| Three.js `MapControls` | 4.7 kB | 107 / 67 px | 1 / 3 px |
| [`camera-controls`](https://www.npmjs.com/package/camera-controls) 3.1.2, MIT | 10.5 kB | 30 / 7 px, with its smoothing | 1 / 0 px |

- **Our own.** It is small, has no picture inside and so is tested without one, and does what we need: stays over the
  land, flies to a place, tells a drag from a tap. `camera-controls` is a sound second choice if it must grow.
- **Tried by touch, from opening to a tower built:** one finger drags, two zoom about the point between them; from afar
  a tap flies there and builds nothing; near, a tap chooses the cell. Buttons: nearer, farther, the whole map, my land.
  A tap on a friend's name flies to their land.
- **Finding one's way:** a small map shows roads, enemies, towers in each player's colour and the part on screen, and
  takes one there. An arrow at the edge names what is out of sight only when it matters: enemies near the keep, a friend
  with many enemies, one's own land.
- **It does not turn by hand** `[A]`: north is the same for all three, so "góc trên bên trái" (the upper left corner) is
  the same place for everyone, and a map is drawn to be read from one side.
- **From others:** something important ["should never just happen off screen without the player realizing
  it"](https://www.gamedeveloper.com/design/ui-strategy-game-design-dos-and-don-ts) (read). The left side ["gets more
  visual attention"](https://www.gamedeveloper.com/disciplines/-where-should-we-place-the-mini-map-), so the small map
  goes there in fast games (read; 2013, not about phones). A gesture nobody shows is missed: ["I didn't see that you can
  zoom out"](https://itch.io/post/9470934), says a player of a small game (read); so the buttons for near, far and whole
  stay on the screen.

## 5. Maps, and what makes them hard

The same ten waves on five maps, 120 random plans for each cell, one player, 20 lives; the share of plans that win as
the enemies' health changes.

| Map | × 0.4 | × 0.6 | × 0.8 | × 1 | × 1.25 | × 1.6 | A game takes |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Small island | | 96% | 89% | 80% | 72% | 58% | 5.5 min |
| Long valley | | 96% | 86% | 64% | 32% | 2% | 15.8 min |
| Terraced hill | | 95% | 82% | 60% | 41% | 13% | 11.9 min |
| Archipelago | | 89% | 71% | 43% | 18% | 2% | 7.2 min |
| River with three bridges | 63% | 12% | 0% | 0% | 0% | 0% | 2.7 min, lost |

- **How the roads run decides, not the size.** The largest map is as hard as the hill; the river, with three short roads
  apart, needs enemies 2.5 times weaker. So every map gets its own numbers from the lab.
- **A long road makes a long game**, up to three times the island's.
- Bloons TD 6 grades its maps the same way: harder ones have [shorter or more paths, and things that block sight and
  building](https://www.bloonswiki.com/Map_difficulty).

| Kind of map | The question it asks | |
| --- | --- | --- |
| Small island | where do I start | tried |
| Long valley | where along the road do I stand | tried |
| River with bridges | which bridge first | tried |
| Archipelago | stop them early on many islands, or late on one | tried |
| Terraced hill | is the high ground worth its price: a longer reach `[A]` | drawn; the rule not tried |
| Three houses, one keep | whose enemies are these | tried |
| Open ground (Q-038) | my towers are the road | tried in the deep dive |
| Two keeps | which one do I give up | idea |

A map becomes another challenge under one condition `[A]`: night from the first wave; no bows; few free cells; wind that
puts lamps out; water that rises and takes cells; towers given, not chosen (a puzzle); endless.

## 6. How a map is made

1. **A sketch in code and the program of section 1** (tried). Short, read like any change and played by bots at once.
   One has to look at the picture to know it is good. The program computes with fractions, which two phones may round
   differently, so it runs on the developer's machine and the game ships the cells `[A]`.
2. **[Tiled](https://doc.mapeditor.org/en/stable/reference/json-map-format/)**, a free editor: hexagons
   (`hexsidelength`, `staggeraxis`), roads as lines, properties of one's own, JSON (read). For someone who draws and
   does not write code; it needs an importer of ours.
3. **An editor of our own.** Not now.

Proposal `[A]`: 1 now; 2 the day a person wants to draw maps.

## 7. Co-op: whose land does the road cross

**The map "three houses":** each player has two gates; their roads join in their own land, and the last third, 10 of 31
cells, crosses the next friend's land before the keep. A's enemies end in B's land, B's in C's, C's in A's.

**The bots:** good wins alone always; fair 59 times of 100; weak 15. "Each alone" looks only after their own road.
"Looks after" also counts a friend's road that crosses their land, more when it leaks. "Helps" also builds up to 3
towers in a friend's land once their own holds. 150 games in each cell, 60 shared lives.

| Team | Lands apart: each alone | Apart: helps | Road crosses: each alone | looks after | helps |
| --- | --- | --- | --- | --- | --- |
| 3 good | 100% | 100% | 100% | 100% | 100% |
| 2 good, 1 fair | 84% | 95% | 85% | 96% | 100% |
| 3 fair | 38% | 37% | 53% | 88% | 89% |
| 2 good, 1 weak | 37% | 57% | 27% | 90% | 99% |
| good, fair, weak | 21% | 25% | 23% | 81% | 89% |
| 1 good, 2 weak | 10% | 13% | 31% | 54% | 72% |

The enemies' health is × 1 where lands are apart and × 0.75 where the road crosses, so that the first two teams have the
same chance alone.

- **Where the road runs is what makes it co-op.** For two good players with a weak one, helping adds 20 points when
  lands are apart, and 72 when the road crosses a friend's.
- **One weak player can lose the game for all, and friends can prevent it.** How often is one number:

  | 2 good, 1 weak | health × 0.75 | × 0.85 | × 1 |
  | --- | --- | --- | --- |
  | Each alone | 27% | 16% | 11% |
  | Looks after and helps | 99% | 85% | 53% |

- **Fewer lives do the same:** with 15 shared lives in place of 60 the same team, looking after each other, falls from
  90 to 56.
- **Roles** (each player has two of the three towers) make working together a must: three good players who do not win 39
  of 100, those who do 100. With a weak player it is 50. A harder way to play, not the first one.
- **Is it any fun to be the weak one?** In a trial of holding a plank, where the team's time was that of the weaker
  partner, people held on longer with a better partner than alone: [by about 72 s when the partner was 1% better, 100 s
  at 40%, 76 s at twice as good](https://pmc.ncbi.nlm.nih.gov/articles/PMC3440153) (read; 135 students, a recorded
  partner). In relay races ["the inferior members … showed the greatest
  gains"](https://education.msu.edu/news/2012/07/weakest-links-show-greatest-gains-in-relay-races) (read). So being
  needed spurs people on, most when the gap is moderate; for a wide gap a head start may help `[A]`.
- **Help by deeds.** Players of League of Legends judge a teammate's commitment by what is ["often demonstrated through
  action rather than explicit communication"](https://arxiv.org/html/2502.17935v1) (read, in part). A friend's tower on
  my land says more than a message.
- **Bots compare rules; they do not set the balance.** "Looks after" is a rule of thumb of ours, and people will do
  better or worse.

## 8. Proposals

All `[A]`; the choices are [Q-039 to Q-042](../questions.md#q-039-does-the-road-in-co-op-cross-a-friends-land).

1. The world of section 1 comes into the game right after the ground is cleared, before more levels.
2. No new package in the game: the model loader and meshopt are parts of Three.js, as decided in Q-036.
3. Maps grow with the player: the first ones fit a screen, later ones do not.
4. In co-op the last third of each road crosses the next friend's land; ring, guest towers and shared lives stay.
5. Two strengths: "Vừa" at × 0.85, "Khó" at × 1.
6. The owner opens the trial on a phone before the size of the largest map is settled.

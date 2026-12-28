---
id: RES-2026-12-28-hex-defense-deep-dive
title: What Thủ Thành needs to go far, in twelve parts
status: draft
date: 2026-12-28
sources:
  - docs/research/2026-12-28-engines-and-growth.md
  - docs/research/2026-12-28-co-op-zones.md
  - docs/research/2026-12-28-tower-defense.md
  - docs/product/games/hex-defense.md
---

# What Thủ Thành needs to go far, in twelve parts

- **Depth:** R3. A line marked **tried** was run in a scratch copy of the game; nothing of it is in the product. A line
  marked **read** is from the page it links to, opened on 2026-12-28.
- **Asked for:** the owner, 2026-12-28, in chat: "tôi muốn hex-defene có thể tiến xa ôn định nên ở đây ta review và spec
  đầy đủ, lựa chọn thu viện, nguôn dồi dào để tạo game thu hút nhé, dưới đây là các hạng mục từ cộng đồng tôi tìm được
  cần reseach qua, hãy deep dive" (I want hex-defense to go far and stay stable, so review it and write the full spec,
  choose libraries and rich sources for an attractive game; below are the parts I found in the community; deep dive into
  them). The list has twelve parts; the sections below keep its numbers.

**In one line:** today's engine can carry the whole game. What is missing is content, a rule that gives it a face
(light), sound, better models and a room for friends. One package comes in for the server (`ws`, chosen in
[ADR-0006](../decisions/0006-stack-baseline.md)) and two parts of Three.js for models; no other engine.

**Not known:** no phone, no real Safari, no mobile network and no person playing. "6 times slower" is Chromium on this
machine with the CPU slowed; the graphics are drawn in software here, so only script time and counts say something.
Firefox was not run.

**Later the same day** the owner asked for lands larger than the screen. The [round on large maps and
co-op](2026-12-28-large-maps-and-co-op.md) turns round what the parts below say about one screen: culling, far models, the
minimap, and lands kept apart.

## The twelve parts

### 1. Loop and architecture

- The game already does what is advised (**read**): [a fixed step with an accumulator, and the picture drawn between two
  steps](https://gafferongames.com/post/fix_your_timestep/); [orders as
  data](https://gameprogrammingpatterns.com/command.html); events returned by a step instead of a bus, which is "only
  when you want to decouple something in time" ([event queue](https://gameprogrammingpatterns.com/event-queue.html)).
- Missing: a flow around a game (choose a level, play, result), a pause of the player's own, and a way to take the scene
  down. The seven faults of the code are in the [note on
  engines](2026-12-28-engines-and-growth.md#in-depth-four-changes-made-for-real).
- For the flow a plain list of states is enough: "sometimes an `if` is all you need"
  ([state](https://gameprogrammingpatterns.com/state.html)).

### 2. Rendering

- **Tried:** 26 to 31 draw calls at any size, because every kind is instanced. Triangles are what grows:

  | | Triangles, shadows included | Script time of a picture, 6 times slower (middle / 95%) |
  | --- | --- | --- |
  | Today, alone, 20 enemies | 82,000 | 14.7 / 23.2 ms |
  | Free models, alone, 20 enemies | 115,000 | 19.1 / 24.8 ms |
  | Free models, 3 players, 46 enemies, 27 towers | 357,000 | 23.0 / 28.5 ms |
  | Free models, 3 players, 150 enemies | 738,000 | 21.5 / 37.3 ms |
  | Free models, 4 players, 150 enemies, 36 towers | 862,000 | 22.2 / 48.3 ms |

- At 150 enemies two thirds of the triangles are enemies and their shadows. With at most 800 triangles for each and a
  soft disc in place of a real shadow, the third scene would come to about 320,000 (a sum, not tried).
- **Read:** [100 to 200 draw calls](https://developer.playcanvas.com/user-manual/optimization/guidelines/) is a sane
  limit on weak phones; crowds are drawn in one call from [a texture that holds the bones'
  moves](https://blog.unity.com/engine-platform/animation-instancing-for-skinnedmeshrenderer). **Tried:** it works in
  our view, one draw for each kind of enemy, walking.

### 3. Camera

- **Tried** with touch events on a 360 px board, alone and on the map of three: two fingers zoom from 1 to 2.4 times and
  move, one finger moves only when nearer than the whole map, the wheel zooms at the pointer. The land under the fingers
  does not slip (0 px), no gesture chose a cell by accident, 42 of 42 taps chose the cell that was seen there, and the
  browser's own page zoom stayed at 1. It is 130 lines; [camera-controls](https://github.com/yomotsu/camera-controls) is
  not needed.
- **Tried:** each player sees the map turned by multiples of 60°, which is exact on hexagons: their own land at the
  bottom, the keep in the middle, friends at the upper sides. This replaces the [earlier
  idea](2026-12-28-co-op-zones.md) of the keep at the bottom.

  | Cell width on a 360 px phone | |
  | --- | --- |
  | Today's map alone | 44 to 47 px |
  | One's own land, 8 rows / 9 rows | 41 to 44 / 37 to 39 px |
  | The whole map of three | 18 to 19 px: to look at, not to tap |

### 4. Grid and maps

- **Tried:** one land drawn once as text and turned gives maps for 1, 2, 3, 4 and 6 players (46, 103, 145, 187 and 271
  cells). A search over random lands found two good shapes: 8 rows with two roads of 10 steps and 18 cells to build on;
  9 rows, two of 12 and 23.
- **Read:** [Tiled](https://doc.mapeditor.org/en/stable/reference/json-map-format/) knows hexagons and writes JSON; the
  editor is GPL, its map library BSD ([its COPYING](https://github.com/mapeditor/tiled/blob/master/COPYING)). Our maps
  are 11 lines of text, readable in a review, so an editor earns its place only when someone who does not write code
  makes maps.

### 5. Paths

- **Fixed roads**, as today, need no search. Roads that join and split were tried in the rules.
- **Open ground**, where towers make the road, **tried**: one field of distances from the keep serves every enemy.

  | 441 cells, 120 towers, 150 enemies | |
  | --- | --- |
  | One field for all, breadth first | 0.008 ms |
  | A* for each enemy | 1.0 ms, 123 times more, the same lengths |
  | "May I build here?" | 0.03 ms |

  Towers stretched the way from 10 steps to 30 (18 towers) and 40 (26). 24 and 39 of the free cells were then refused,
  since they would close it. With 80 enemies walking, none was trapped. This is what [Red Blob
  Games](https://www.redblobgames.com/pathfinding/tower-defense/index.html) advises.
- **Found:** a tower must not go on a cell an enemy stands on or walks to; when enemies come closer than a cell apart,
  the most wanted cells never come free. So open ground needs building between waves, or gaps in them.

### 6. Play and balance

**Tried:** a lab where bots play 360 random plans through ten waves, about 12 seconds of one core for each row.

| Share of plans that win | One kind of tower | Two kinds | Three kinds | Of the wins, without a loss | Lives left, middle |
| --- | --- | --- | --- | --- | --- |
| Today | bows 100%, frost 38%, cannons 0% | 93% | 100% | 53% | 20 |
| Thicker armour, faster runners, waves that grow | 0% | 16% | 69% | 35% | 15 |
| and cannons break ice (+60% on a slowed enemy) | 0% | 21% | 93% | 53% | 20 |
| and night from wave 5: 70% damage outside the light, no lamp built | 0% | 19% | 57% | 32% | 17 |
| the same, 2 lamps built | 0% | 31% | 77% | 24% | 16 |
| night at 50%, no lamp / 2 lamps | 0% | 2% / 28% | 5% / 75% | 0% / 24% | 9 / 15 |

- Today a player who builds and raises nothing but bows always wins. Three changes of numbers and one new pair (frost,
  then cannon) cure it.
- **Light makes a choice worth making:** two lamps in place of two towers raise the wins from 57% to 77%. It works only
  when towers light no more than their own cell; with one cell around each tower the rule changes nothing (91% against
  93%).
- **Others have tried light, with mixed luck** (**read**): in [Night Wave](https://ficticious.itch.io/night-wave) one
  builds lamp posts "to push back the darkness and illuminate your enemy's paths"; a player of a jam game wrote that
  ["towers only attack when there's light has so much potential"](https://itch.io/post/15749015); the makers of another
  [cut most of it](https://itch.io/post/10903928), since it "proved not that fun". They do not say why. So the rule is
  not new, and it must be proven on one level before others rest on it.
- Bots are not people: these numbers compare rules. A person must still find it fun.
- **Read:** in [Defenders of the Last
  Colony](https://www.gamedeveloper.com/business/defenders-of-the-last-colony-postmortem) "too much stuff" hurt the play
  and its tutorial slides were skipped; [OMG:
  TD!](https://www.gamedeveloper.com/business/postmortem-red-rocket-games-omg-td-) removed its energy meter because it
  annoyed players, lost most of them where prompts piled up at the end of level 3, and its 20 levels lasted 10 days;
  [Kingdom Rush](https://www.gamedeveloper.com/design/kingdom-rush---the-wonderful-campaign-level-design) brings one new
  thing at a time; [Defender's
  Quest](https://www.gamedeveloper.com/design/optimizing-tower-defense-for-focus-and-thinking---defender-s-quest) lets
  the player give orders while the game stands still.

### 7. Playing together

- **Tried:** a room that knows nothing of the game. It stamps each order with a seat and a turn of 100 ms, keeps the
  row, and sends it on; every phone plays the row. Bots, real WebSockets and simulated networks; a game is 5 to 6
  minutes.

  | | 2 players | 3 players | 4 players |
  | --- | --- | --- | --- |
  | Orders in a whole game | 75 | 109 | 138 |
  | The row of the whole game | 3.5 kB | 5.2 kB | 6.6 kB |
  | Down, for each player | 66 B/s | 77 B/s | 81 B/s |
  | Playing the whole row again, the slower run: here / Chromium 6 times slower / WebKit | 53 / 542 / 80 ms | 43 / 253 / 60 ms | 68 / 444 / 87 ms |
  | All copies equal at the end | yes | yes | yes |

- **Someone who drops or comes late gets the row and plays it from the start**, in about half a second at worst. A copy
  spoiled on purpose was found at the next check and put right the same way. So the server needs no rules, no snapshots
  and no version of the game.
- **From a tap to its effect** (middle / 95%): home Wi-Fi 158 to 180 / 200 to 220 ms, 4G 324 to 352 / 414 to 448 ms,
  poor 4G 904 / 1,036 ms. The picture stops 0.5, 2 to 2.5 and 2.9 times a minute. Without a buffer that learns, it stops
  hundreds of times.
- **Sending the state instead** costs 14 to 21 times more: 1,058 and 1,603 B/s for 2 and 3 players with
  [Colyseus](https://docs.colyseus.io/deployment)' own encoding.
- **If the server also played the rules**, a room would take 0.03% of a core. That door stays open.
- **iPhones:** [WebKit bug 308073](https://bugs.webkit.org/show_bug.cgi?id=308073), open: after the phone wakes, a new
  WebSocket may never connect while `fetch` still works. **Tried:** the same numbered turns over one long HTTP answer
  (server-sent events) and small posts: a player away for 20 seconds asked for turns from the last one they had, got the
  196 missed in one go, and all copies were equal. It costs 240 B/s down.

### 8. State

- **Tried**, 120 towers and 400 enemies, one step: plain objects 0.60 ms, bitECS 1.12 ms, koota 7.28 ms, of the 50 ms
  there are. **An entity system would be slower and solve nothing we have.** [The component
  pattern](https://gameprogrammingpatterns.com/component.html) warns of the same.
- **Tried:** 37 fingerprints of games of 1 to 4 players are equal in Node 26.13, Chromium 159 and WebKit 27.2.

### 9. Models and other files

- **Tried:** 18 buildings and plants from [KayKit](https://kaylousberg.itch.io/kaykit-medieval-hexagon) baked to 224 kB
  (127 kB gz), 5 walking monsters from [Quaternius](https://quaternius.com/packs/ultimatemonsters.html) to 135 kB (74 kB
  gz), all 11 we liked to 283 kB (155 kB gz). Loading and preparing them took 127 ms here. The game's script grows from
  174 to 209 kB gz.
- **One rule of colour for each hour turns any free model into our lamplight.** It was fitted to our own 23 paints and
  misses them by 0.04 of 1 on average. Lamplight is painted into the model, so it costs nothing while playing.
- Skeletons read worse from 52° than round monsters with one strong colour. Heads must not be simplified much: skulls
  became boxes.

### 10. Screens and touch

Five screens for a phone and one for a computer were laid over the running game: choosing a level, building, the coming
wave, playing together, the result.

- Six towers fit in one row of 48 px buttons with a picture and a price each; the map above keeps cells of 40 px or
  more.
- A minimap was left out: zooming out shows more, on the same map. The words on the panel are lines, not slides (part
  6).

### 11. Speed

The numbers are in part 2. **Tried** besides: no function stands out in a profile; splitting a shared material changed
nothing (12.3% against 10.7% of the script); memory stays between 19 and 42 MB. **The one thing that decides, a real
phone, is not measured.**

### 12. Tests, delivery, trouble

- **Tried:** the graphics memory taken from the game and given back: the picture is equal to the last pixel. While it is
  gone the board is empty and nothing says so.
- **Read:** [WebGL best practices](https://developer.mozilla.org/en-US/docs/Web/API/WebGL_API/WebGL_best_practices) ask
  a game to be ready for that loss, and to offer a choice of quality.
- What exists: unit tests, whole games by bots, one of them with a known fingerprint, conformance in two browsers, e2e,
  one image for each deployable, CI on every pull request. What is missing: the balance lab, the network lab, a script
  that measures a picture's cost, and pictures of each level.

## Packages

| Need | Choice | Why not the others |
| --- | --- | --- |
| Drawing | Three.js 0.188 on WebGL (in use, MIT) | Babylon, PlayCanvas: 2 to 2.6 times the size; WebGPU: slower with many meshes |
| Reading models | `GLTFLoader` and the meshopt decoder, both inside Three.js: +29 kB gz | – |
| Baking models, on the developer's machine only | `@gltf-transform/core`, `functions`, `extensions` 4.5 and `meshoptimizer` 1.3, all MIT; an image reader for packs that colour by a picture | By hand in Blender: not repeatable |
| Rooms | `ws` 8, by [ADR-0006](../decisions/0006-stack-baseline.md) | Colyseus: a framework for sending state, which we do not send |
| Sound | Our own, extended | Howler: last release 2023, no groups with their own volume |
| Camera, paths, state, tweens, physics, particles | Our own | Measured in part 3, 5, 8 and in the [note on engines](2026-12-28-engines-and-growth.md#ready-made-packages) |

## Where models and sound come from

The licence is what the pack's own page said on 2026-12-28; the file in the download is read again before anything goes
in (REQ-GAMES-012).

| Source | What | Licence | For |
| --- | --- | --- | --- |
| [KayKit Medieval Hexagon](https://kaylousberg.itch.io/kaykit-medieval-hexagon) | over 200 models on hexagons, glTF | CC0, no credit needed | towers, keep, houses, hills |
| [KayKit Forest](https://kaylousberg.itch.io/kaykit-forest), [Halloween](https://kaylousberg.itch.io/halloween-bits), [Dungeon](https://kaylousberg.itch.io/kaykit-dungeon-remastered), [Resource](https://kaylousberg.itch.io/resource-bits) | over 100, 60, 200 and 75 free models | CC0 | later levels: a forest, a graveyard, a mine |
| [KayKit Adventurers](https://kaylousberg.itch.io/kaykit-adventurers), [Skeletons](https://kaylousberg.itch.io/kaykit-skeletons) | 5 and 4 characters, moving | CC0 | people of the keep; a boss |
| [Quaternius Ultimate Monsters](https://quaternius.com/packs/ultimatemonsters.html) | 50 moving monsters | CC0 | enemies |
| [Quaternius Fantasy RTS](https://quaternius.com/packs/ultimatefantasyrts.html), [Medieval Village](https://quaternius.com/packs/medievalvillagemegakit.html) | 128 and over 300 models | CC0 | buildings that grow with each level |
| [Poly Pizza](https://poly.pizza/) | many authors | each its own: CC0 or CC-BY 3.0 | single pieces |
| [Fantasy Ambient Sound Effects](https://essencescape.itch.io/fantasy-ambient-sound-effects-pack-cc0) | 2 GB: hits, spells, monsters, places | CC0 | effects |
| [Abstraction Music Loop Bundle](https://tallbeard.itch.io/music-loop-bundle) | over 200 loops | CC0; its author does not want it used for NFTs or to train AI | music |
| [Sonniss GDC](https://sonniss.com/gameaudiogdc) | large archives of effects | its own, free of royalties | effects, after reading its terms |
| [Freesound](https://freesound.org/help/faq/) | single sounds | each its own: take CC0 only | what is still missing |

Some newer kits of Quaternius carry its own QAL licence instead of CC0 ([its FAQ](https://quaternius.com/faq.html)): the
kit's page says which. Not used: [Pixel RPG Music
Pack](https://alkakrab.itch.io/free-12-tracks-pixel-rpg-game-music-pack) names no licence, only "Absolutely Free For
Commercial use". Not checked: Kenney and OpenGameArt refuse automated reading; a person can open them.

## Options

| Option | Cost | Risk |
| --- | --- | --- |
| A. Grow on today's code, content first | least now | the [seven faults](2026-12-28-engines-and-growth.md#in-depth-four-changes-made-for-real) make each level and tower slower; co-op is written twice |
| B. Two refactors, then three levels worth playing, a real phone and the owner's word; then the rest; then friends | two packets with nothing new to see, then the game grows | the light rule may not be fun: it is known after three levels, not after eight |
| C. Everything in the spec at once | most | nothing to play for a long time |

## Recommendation

**B.** High confidence in the engine, the room and the sources, which were tried; medium in the light rule and the
balance, which only bots have played; none yet about a real phone. The spec is [the game's
page](../product/games/hex-defense.md), its construction [here](../architecture/hex-defense.md), the room
[ADR-0015](../decisions/0015-rooms-that-only-order.md), and what the owner chooses is Q-034 to Q-038 in the
[questions](../questions.md).

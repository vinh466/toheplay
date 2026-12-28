---
id: ARCH-hex-defense
title: How Thủ Thành is built
status: draft
date: 2026-12-28
sources:
  - docs/product/games/hex-defense.md
  - docs/research/2026-12-28-hex-defense-deep-dive.md
  - docs/research/2026-12-28-engines-and-growth.md
  - docs/decisions/0014-a-frame-for-many-games.md
---

# How Thủ Thành is built

The design of `games/hex-defense`: what a player gets is in [the game's page](../product/games/hex-defense.md), numbers
and trials in the [deep dive](../research/2026-12-28-hex-defense-deep-dive.md). A part that is not in the code yet names
the packet that brings it, in *italics*; the order of packets is in the
[plan](../plans/p3-mvp/plan.md#m9--the-tower-defense-alone).

## 1. Parts

```
 taps, keys ─► ui ──command──► rules ──events──► scene, sound
               ▲                 │ state            ▲
               └────── read ─────┴──────── read ────┘
 clock  : screen time ─► steps           save : state ─► save()
 net    : orders ⇄ hub ⇄ server          (together only)
```

| Folder | What | May import |
| --- | --- | --- |
| `rules/` | The game as a pure machine: state, commands, events | `rules`, `content` |
| `content/` | Towers, enemies, levels: numbers and text | `rules` for types and hexagons |
| `client/scene/` *(td-parts)* | The picture: renderer, camera, land, one file for each tower and enemy, hours | `rules`, `content`, Three.js |
| `client/ui/` *(td-parts)* | Panels, buttons, words: plain DOM | `rules`, `content` |
| `client/net/` *(td-coop)* | A seat in a room | `rules` |
| `client/` | The flow, the clock, the save; the only place that knows all of the above | everything |

- **Data goes one way.** A tap becomes a command; the rules take it or refuse it; the scene and the panels read what
  came of it. Nobody but the rules changes the state.
- **No bus, no container.** A step returns its events in a list, and each part is given what it needs when it is made.
  Both would hide who calls whom in a game of this size.
- **A check keeps the borders** *(td-parts)*: `rules/` and `content/` never import the picture, the DOM or Three.js.

## 2. Flow and clock

- **The flow** is one value: `levels`, `playing`, `over`. Playing holds a level, its state, a scene and its panels, and
  gives all of it back when it is left *(td-parts: `dispose` for the scene; td-screens: the levels)*.
- **The clock** turns screen time into whole steps, 20 a second. One picture brings at most 100 ms; a longer gap is
  dropped, not caught up. The picture is drawn between the last step and the next.
- **Speed** is more steps for the same time. **Pause** is none; commands are still taken *(td-screens)*.
- **Drawn only when something changes**, so a waiting game costs no battery.

## 3. State, commands, events

- **The state is one plain object** of whole numbers, small enough to save whole. No classes and no entity system: 120
  towers and 400 enemies take 0.6 ms of the 50 ms a step has.
- **A command** is data: its type, its player, its cell. The same function says whether it is allowed to a button, to
  the rules and to a friend's phone.
- **The order of a step** is part of the rules: enemies come, walk, reach the keep; shots land, hit, kill, pay; towers
  aim and shoot; the wave ends. Commands go in before the step.
- **No clock, no chance, no fractions in the rules.** What needs chance takes it from a seed in the state
  (`packages/rules`) *(td-content, endless)*.
- **A fingerprint** of the state tells whether two copies are the same game. Every change of rules or numbers changes it
  on purpose, in the same commit.
- **Versions.** A save names the version of the rules *(td-levels)*. A game under way from other rules is dropped with
  one line on the screen; the lamps won are kept.

## 4. Grid, maps, levels

- **Hexagons in axial coordinates** `q, r`; the squared distance is q² + qr + r², so no square root and no rounding
  enters the rules. A cell is 1024 units.
- **A map is text**, one line for each row, read and reviewed at a glance.
- **A level** *(td-levels)* is one file: its map, its gates and roads, its hours, its waves, gold and lives, and the
  towers it opens. The rules get the level and know no other.
- **World and grid:** `client/place.ts` alone turns a cell into a place in the picture and back. Heights are only in the
  picture; the rules are flat.
- **A cell is free** when it is grass, holds no tower in the state, and lies where this player may build. Nothing else
  keeps count of it.
- **A level is checked before it is built into the game:** every gate reaches the keep, every road is one line except
  where it joins or splits, at least 12 free cells lie beside the road `[A]`, and the map fits a 360 px phone with cells
  of 40 px.
- **A map for friends** is one land, turned by multiples of 60°, exact on hexagons; the seat tells how far.
- **No map editor now:** `pnpm lab` shows a level as it will look. An editor waits for someone who makes maps without
  code.

## 5. Paths

- **A fixed road** is a list of cells; an enemy holds its road and how far it is. Where a road splits, the enemy's
  number picks the way, so every phone picks the same.
- "Furthest along" is counted from the keep back, so towers choose well where roads have different lengths
  *(td-levels)*.
- **Open ground** (LATER, [Q-038](../questions.md#q-038-does-thủ-thành-get-open-ground-where-towers-make-the-road)): one
  field of distances from the keep, computed again when a tower is built or sold, serves every enemy. A tower is refused
  when a gate or an enemy would lose its way, or when an enemy stands on the cell or walks to it. No A*: 123 times the
  work for the same roads.

## 6. The scene

- **Three.js on WebGL.** Every kind of thing is one merged shape drawn once with many places, so draw calls do not grow
  with the game.
- **Layers, from the bottom:** land, things that stand on it, enemies and towers, soft light, marks for the finger, then
  the panels in DOM.
- **Left out, with the reason:** culling and levels of detail (the camera shows nearly everything at one distance), glow
  over the whole screen (18 draws for one ball), real lamps (every pixel would pay for every lamp), `BatchedMesh` (it is
  for many different shapes; ours are few shapes, repeated).
- **Made once, filled again:** each kind has room for its largest crowd from the start; nothing is made or thrown away
  while playing.
- **One look for each tower and enemy** *(td-parts)*: a record with its shapes for each level, its light, its shot and
  its fall, required by its type. A new tower without a look does not compile; today it is drawn as a cannon.
- **Colours by paint, not by picture:** a shape names a paint, an hour gives each paint its colour and sets two lights.
  No lamp is a real light: some paints glow by themselves, and soft discs lie on the ground.
- **The light rule in the picture** *(td-light)*: the land is painted dark where `rules` says dark, from the same
  function, whenever a lamp comes or goes.
- **Enemies walk** *(td-art)* by a texture that holds the moves of their bones: one draw for each kind, however many.
- **Two qualities** *(td-feel)*: the full one; and a simple one without moving shadows, with fewer particles and a pixel
  ratio of at most 1.5. The game measures its first seconds and chooses; the player can change it.
- **It can go away:** everything made is given back, counted by a test that opens and leaves a level ten times
  *(td-parts)*.

## 7. The camera

A small rig of our own *(td-camera)*: how near, and how far aside. It keeps the point of land under the fingers where it
is, stays over the map, and says whether a touch moved it, so that the tap after it chooses nothing. Its limits and
moves are in [the game's page](../product/games/hex-defense.md#camera). It holds no picture, so it is tested without
one.

## 8. Files: models and sound

```
 a pack (its page, its licence) ─► assets/source ─► bake ─► one .glb ─► load ─► paint by hour ─► instance
```

- **Baked on the developer's machine** *(td-art)*: colours from the pack's picture go into the corners, parts become one
  mesh, triangles go down to the budget, meshopt packs it. The result is checked in; a test bakes again and compares.
- **`assets/credits.json`** names each source: page, author, licence, the day it was read, the fingerprint of the file.
  A file without an entry fails the build (REQ-GAMES-012).
- **No pictures inside models:** the platform's policy refuses `blob:` addresses, and vertex colours need none.
- **Loading:** land and towers first, then the monsters of the level, then sound. The board shows at once and says what
  is still coming. All of it is kept for playing offline.
- **Missing is not broken:** a model that does not load is drawn as a plain shape of its paint; sound that does not load
  is silence.
- **Sound** is short M4A files decoded into memory, with groups for effects and music and at most 12 voices
  *(game-sound)*.

## 9. Panels and input

- Plain DOM over one canvas. The panel is built again only when what it is for changes: WebKit drops a click whose
  button was replaced under the finger.
- A button asks `allowed()` and holds its command; keys press the same buttons.
- Words live in one file for each language; no word is in the code of a panel.

## 10. Together

*(rooms, td-coop)* The room is [ADR-0015](../decisions/0015-rooms-that-only-order.md): the server puts orders in a row,
each phone plays the row. In the game:

- **A turn is 100 ms, two steps.** An order takes effect when it comes back in a turn. Until then the cell shows the
  tower as a shadow, so the finger feels an answer at once.
- **The phone holds turns back a little** and learns how much from the network, so a late one does not stop the picture.
- **Coming back is playing the row from the start**, unseen, in about half a second.
- **Every 5 seconds each phone sends its fingerprint.** If two differ, all play the row again; if they still differ, the
  game stops with a line that says so, and reports it.
- **Alone is the same code** with a row that comes from the game itself.

## 11. Speed

Budgets are in [the game's page](../product/games/hex-defense.md#budgets). One script *(td-art)* opens the heaviest
scenes with the CPU slowed six times and writes draw calls, triangles and script time beside the budget; it fails when a
scene is more than a fifth over. On a phone, the settings of the game say how many pictures a second the last wave had
*(td-feel)*. The hub opens a game in a frame and passes nothing on, so a switch in the address would never reach it.

What to do when a scene is too heavy, in this order: simpler enemies, discs for shadows, fewer particles, fewer pixels.

## 12. Tests

| What | How | When |
| --- | --- | --- |
| Rules, hexagons, levels, save, clock, camera | Unit tests | every commit |
| The same game as before | Whole games by bots with a known fingerprint, one for each level | every commit |
| The same game everywhere | Those games in Node, Chromium and WebKit *(td-levels)* | every pull request |
| Balance | The lab: 360 plans for each level against the targets of the game's page *(td-balance)* | a change of `content` or `rules` |
| Networks | Two to four phones, simulated Wi-Fi, 4G, poor 4G, one that drops, one that is spoiled *(td-coop)* | a change of `rules` or `net` |
| Picture | Each level and hour, on a phone and a computer; touch by real touch events | every pull request, seen by a person |
| The platform's rules | Conformance and e2e, Chromium and WebKit | every pull request |
| A real phone | The owner plays; the pictures a second of the last wave go in the log | each stage of the plan |

**Delivery** is the platform's: static files under a version that never changes, one image for all games, kept on the
device for playing offline; the room lives in the API, with the rest. **Watching** *(rooms, telemetry)*: the server logs
that a room opened, closed, lost a seat or found two copies apart, never who said what; errors and picture times of the
game wait for REQ-GAMES-013.

## 13. When something goes wrong

| What | The player sees | What the game does |
| --- | --- | --- |
| The phone takes the graphics memory back | "Đang lấy lại hình…", the game paused | draws again when it returns; after 5 seconds a button that opens the game again |
| No WebGL | One line, today's | nothing more |
| A save fails | One line, and play goes on | tries again at the next command |
| A save does not read | A new game; the lamps if they read | never repairs, never guesses |
| A model or sound does not load | A plain shape, or silence | tries again at the next level |
| The room does not answer | "Đang vào lại…"; the map waits | comes back by itself; after a minute offers to go on alone `[A]` |
| Two copies differ | A short stop | section 10 |
| An error in the code | One line and "Mở lại" | the save stays; reported once the platform has telemetry (REQ-GAMES-013) |

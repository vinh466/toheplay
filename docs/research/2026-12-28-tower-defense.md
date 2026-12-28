---
id: RES-2026-12-28-tower-defense
title: A tower defense on Three.js, alone first and co-op later
status: draft
date: 2026-12-28
sources:
  - docs/decisions/0014-a-frame-for-many-games.md
  - docs/architecture/contracts/game-contract.md
  - docs/product/vision.md
---

# A tower defense on Three.js, alone first and co-op later

- **Depth:** R3: a throwaway trial (rules in integers, a Three.js view, three towers, three enemies), not in this repository.
- **Asked for:** the owner, 2026-12-28 ([ADR-0014](../decisions/0014-a-frame-for-many-games.md)): "hình ảnh 3D goc nhìn từ
  trên xuống", single player as the MVP, then co-op for 2 and 3. The play itself is still to be talked through with the owner.

## Facts

### Measured in the trial

| What | Result |
| --- | --- |
| Three.js 0.188 (MIT) with the whole trial | 563 kB, 142 kB gzipped |
| Draw calls, with instancing | 19, at 21 enemies and at 524 |
| Script time to draw a frame, CPU ×4 slower, 95th percentile | 7.7 ms at 224 enemies, 8.8 ms at 524 |
| The rules, one step | 0.014 ms on the developer's machine |
| Same results in Node, Chromium and WebKit | yes: 120 checks out of 120, over 5 games of 10 minutes |
| What three players would send in 10 minutes | 242 commands, 6.5 kB in all |

**Not measured:** the graphics chip. The trial ran on a software renderer, so only the script's time counts; its frame rate
says nothing about a phone. A real phone must decide shadows, resolution and how many enemies.

### Looks

- **Straight down** reads best as a board, but a tower becomes a circle: its height, and most of the 3D, is lost.
- **Tilted, about 60°** still reads as from above, shows each tower's shape, and fits 8 × 11 cells on a phone held upright.

### Read elsewhere

Pages opened on 2026-12-28, unless marked.

- `WebGPURenderer` was about twice as slow on the CPU as `WebGLRenderer` with 4 000 meshes, in [one user's
  test](https://discourse.threejs.org/t/webgpurenderer-2x-slower-cpu-and-5-10x-slower-first-frame-than-webglrenderer-on-many-mesh-scenes-r183-same-on-both-backends/91904)
  on a strong desktop (r183).
- [Lockstep](https://gafferongames.com/post/deterministic_lockstep/) sends only inputs, so its traffic does not grow with the
  number of objects; it needs every machine to compute the same, and warns about floating point.
- A tower defense on Three.js released this month uses [a fixed step apart from the
  drawing](https://discourse.threejs.org/t/apogee-keep-3d-orbital-star-station-tower-defense-roguelite-in-three-js-webgl2/98426).
- [Kenney's kit](https://kenney-assets.itch.io/tower-defense-kit): more than 160 models, CC0, glTF among the formats. Its files
  were not opened.
- Placing a tower at the first touch annoys phone players; [one game](https://itch.io/post/15343921) had to require a
  movement first.
- **Not found:** how Bloons TD 6 shares money and map in co-op (its wiki did not open), and figures on session length.

### What our own rules ask

- "No countdowns" ([vision](../product/vision.md), principle 3): a wave starts when the player says so. A pause is always there.
- A game never talks to the server itself: in co-op the hub holds the connection and the contract carries the messages.
- Saves go through `save()`, 64 KiB by default: a list of commands fits easily.

## Options

### The view

| Option | For | Against |
| --- | --- | --- |
| **Three.js alone, `WebGLRenderer`** | Small, works on every phone we aim at `[A]`, nothing between us and the drawing | We write our own scene code |
| React Three Fiber | Familiar to React people | React on top, and the frame loop inside it |
| `WebGPURenderer` now | The future of Three.js | Slower in the one test found; little gain at this size |

### Co-op

| Option | For | Against |
| --- | --- | --- |
| **Lockstep through our server**: it orders the commands and stamps each with a step; every phone computes the same game | A few bytes; a player who drops comes back by replaying the commands; one set of rules for one and for three | The rules must stay exact: integers only, checked by a hash |
| The server plays, phones show | Nothing to diverge | Load on our one API process; constant traffic; smoothing in the view |
| One player's phone is the host | No server work | The game dies with that phone |

### The play, to talk through

| Question | Options | Proposed `[A]` |
| --- | --- | --- |
| Who defends what | 1. dough figurines guard the village's communal house (đình) · 2. a classic castle · 3. a fantasy of its own | 1: it is the name Tò He, and soft shapes are easy to draw well |
| The road | 1. fixed · 2. the player's towers make the maze | 1 for the MVP; 2 as a later map |
| A game's length | 1. 5 to 8 minutes · 2. 15 minutes and more | 1, kept at every wave |
| What brings one back | 1. maps with stars · 2. endless · 3. a choice of three gifts after each wave | 1 in the MVP, then 3 |
| Models | 1. drawn in code · 2. Kenney's CC0 kit · 3. our own, made with AI and approved by the owner | 1 for the first slice, then 3 |
| Co-op money | 1. each their own, and can give · 2. one purse | 1 |

## Recommendation

**Three.js alone with `WebGLRenderer`, a tilted view, and rules in integers with a fixed step, apart from the view.** High
confidence. The single-player game then already speaks in commands, so co-op adds a room and not a second game.

**First slice** `[A]`: one map, three towers with three levels each, four enemies, ten waves, 5 to 8 minutes, saved at each
wave. It answers two things: is it fun, and does it run on the owner's phone. Everything else waits for those answers.

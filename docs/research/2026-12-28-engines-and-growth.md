---
id: RES-2026-12-28-engines-and-growth
title: Can today's code grow, and which ready-made engines would help
status: draft
date: 2026-12-28
sources:
  - docs/research/2026-12-28-architecture-review.md
  - docs/research/2026-12-28-client-stacks.md
  - docs/research/2026-12-28-tower-defense.md
  - docs/decisions/0014-a-frame-for-many-games.md
---

# Can today's code grow, and which ready-made engines would help

- **Depth:** R3: every change below was made in a scratch copy of the game, and the packages that could come in were run under the
  games' real Content-Security-Policy, in Chromium and in WebKit; of the others only the size was measured. Nothing of it is in
  the product.
- **Asked for:** the owner, 2026-12-28, in chat: "ta review đánh giá sạch từ đầu về kiến trúc phần mềm hiện tại ok chưa , research giúp tôi
  các engiene như vật lý, âm thanh , đồ họa có thể dùng package chuyên sẳn có để mở rộng tốt hơn k, review về tính mở rộng của impl hiện
  tại" (review the software architecture from scratch; would ready-made packages for physics, sound and graphics let us grow
  better; how far can today's implementation grow), "có thể sẽ refactor để tối ưu nhé" (perhaps we refactor).

**In one line:** the platform and the choice of Three.js are right and stay; Thủ Thành's rules know only one map, one road and one
list of waves, and that must change before more content or co-op; of the ready-made packages, few earn their place today.

**Not known:** nothing here was measured on a phone. "At a quarter of the speed" is Chromium on this machine, slowed four times.
WebKit here is the Linux build, not Safari.

## The whole picture

What the [morning's review](2026-12-28-architecture-review.md) found still holds after three more merges: the third game, on a new
stack, needed no change in the hub, the API, the saves or the protocol. Five of its packets are **decided and not
built** (`game-frame`, `game-delivery`, `game-ui-frame`, `shelf-continue`, `daily-stamp`), and the third game paid for the first three:

| | Today, 3 games |
| --- | --- |
| Files outside its folder that name a game by hand | 7, one of them its own browser test |
| Vite file, copied | 43 to 45 lines each, 4 to 6 lines apart |
| Helpers written again in Thủ Thành though Chạm Ghép has them | elements, buttons, reading a save, the panel |
| A check that a game's rules do not reach into its picture | none; `check-boundaries.ts` reads only `apps/api/src` |

## In depth: four changes, made for real

Each was built in a scratch copy of `games/hex-defense`, with types and tests.

| Change | Files | Lines | What it showed |
| --- | --- | --- | --- |
| A tower that poisons and an enemy that heals | 8 | +79 −18 | Cheap: 34 of the lines are the new rule itself. |
| A map with two gates | 12 (4 of them tests) | +81 −50 | `map.road` and `map.length` are read everywhere. |
| Each level with its own map, waves, gold and lives | 12 | +206 −179 | Waves, gold and lives are global constants of the rules. |
| Roads that join on the way | 1, and a test | +22 −11 | Today's reader refuses a joint. |

The last three together, without tests: 10 files, +198 −140. **The first level then plays exactly as before**: the same bot
wins at step 6,921 with 20 lives and 68 gold after 42 commands. The two-gate map also draws in the present view.

What holds:

- **Rules apart from the picture.** Fixed steps, whole numbers, commands that carry a player. Gold is already kept for each player.
- **Speed.** A step takes 0.4 ms with 60 towers and 150 enemies, and 0.7 ms with 120 and 400 (worst 12 ms), of the 50 ms it has.
  A three-player game fits, and an entity system (ECS) would solve a problem we do not have.
- **The compiler as a guard.** Naming a new tower breaks the build in most of the places that must know it.

What does not:

| # | Finding | Where |
| --- | --- | --- |
| 1 | One map, one road, one list of waves, one purse to start with. | `rules/game.ts`, `content/units.ts`, `rules/map.ts` |
| 2 | **A forgotten tower is drawn as a cannon**, with no error: the last branch is `else`. Its shot becomes an iron ball the same way. | `client/view.ts`, `drawTowers`, `drawShots` |
| 3 | One tower's look is spread over seven tables and branches in two files. | `client/view.ts`, `client/models.ts` |
| 4 | The view cannot be taken down (no `dispose`), so a level cannot be changed without loading the game again. | `client/view.ts` |
| 5 | State, saving, panels, keys, sound and the clock are one function of about 340 lines. | `client/game.ts` |
| 6 | The save accepts one player only, and any new field drops the game under way. | `client/save.ts` |
| 7 | Sound is eight fixed names made by an oscillator: no recorded sounds, no music, no volume for each, no sound of a game's own. Thủ Thành uses five of them; a shot is silent. | `packages/game-ui/src/sound.ts` |

Finding 1 blocks `td-content` and M10. Findings 2 to 5 make each new thing slower and easier to get wrong. 7 blocks the sound of
`td-feel`.

## Ready-made packages

Sizes are of a small bundle that uses what we would use, minified and compressed (gz). Versions and dates are npm's, 2026-12-28.

### Physics

120 boxes fall in a heap for 240 steps.

| Package | gz | Ready, at a quarter of the speed | A step, 95th percentile | Under our policy | State |
| --- | --- | --- | --- | --- | --- |
| Our own fall, bounce and slide | 0.6 kB | at once | 0.9 ms | runs | pieces do not touch each other |
| [cannon-es](https://www.npmjs.com/package/cannon-es) 0.20 | 25 kB | at once | 32 ms | runs | last release 2022 |
| [crashcat](https://www.npmjs.com/package/crashcat) 0.0.6 | 85 kB | 8 ms | 16 ms | runs | young: 15 releases in 2026 |
| [Box3D](https://www.npmjs.com/package/box3d.js) 0.1 | 367 kB | – | – | **blocked**: it builds code from text | young |
| [Jolt](https://www.npmjs.com/package/jolt-physics) 1.1 | 956 kB | 1,104 ms | 7 ms | runs | active |
| [Rapier](https://www.npmjs.com/package/@dimforge/rapier3d-deterministic-compat) 0.21, deterministic | 1,650 kB | 323 ms | 9 ms | runs | active |

All that ran gave the same result to the last bit in Chromium and WebKit on this machine; in Node, crashcat's differed and
Rapier's did not. Only Rapier
[promises it across platforms](https://rapier.rs/docs/user_guides/javascript/determinism), for the same version and start.
In 2D, by size only: Matter 28 kB (last release 2024), Planck 46 kB (active), Rapier 2D 1,293 kB.

**Verdict:** a tower defense needs none. Its enemies walk a road and its shots land at a known step; a physics engine in the
rules would put fractions where whole numbers keep co-op in step. Pieces that fly off a hit are 15 lines. A game *about* physics
would choose its own: Planck in 2D, crashcat or Rapier in 3D.

### Sound

| Package | gz | Runs under our policy | State | Gives |
| --- | --- | --- | --- | --- |
| Our own today | 1 kB | yes | – | eight made sounds |
| Our own, with recorded sounds, music, a volume for each and a limit on voices | about 2 kB `[A]` | yes, tried | – | what `td-feel` needs |
| [ZzFX](https://www.npmjs.com/package/zzfx) 1.4 | 1 kB | yes | active | many made effects from numbers |
| [Howler](https://github.com/goldfire/howler.js) 2.2.4 | 10 kB | yes | last release 2023; 365 open issues | loading, sprites, old browsers |
| [Tone](https://www.npmjs.com/package/tone) 15 | 64 kB | yes | active on test releases | instruments and a score |

**Verdict:** extend our own. The browser already has the engine; Howler's worth is in browsers we do not support, and it has no
groups with their own volume. Tone only for a game about music. Recorded sounds go in as M4A (AAC): WebKit's record with Opus is
[uneven](https://bugs.webkit.org/show_bug.cgi?id=245428). They are decoded into memory, not streamed through `<audio>`: our worker does
not answer [requests for a part of a file](https://web.dev/articles/sw-range-requests). A minute of stereo is then about 21 MB of memory,
so music is short loops.

### Graphics

| Choice | gz, with what we use | Notes |
| --- | --- | --- |
| **Three.js 0.188, WebGL** (today) | 149 kB | 10 releases in 2026 |
| Three.js, WebGPU renderer | 231 kB | falls back to WebGL; [slower with many meshes](https://discourse.threejs.org/t/webgpurenderer-2x-slower-cpu-and-5-10x-slower-first-frame-than-webglrenderer-on-many-mesh-scenes-r183-same-on-both-backends/91904) in one report of May 2026, with no fix there |
| PlayCanvas 2.25 | 302 kB | an engine around an editor |
| Babylon 9.40 | 395 kB | the most built in |

PlayCanvas and Babylon were measured by size only. What can be added to Three.js (meshopt, three.quarks and glow were run, the rest
measured by size only):

| Addition | gz | Verdict |
| --- | --- | --- |
| Models from Blender or a pack: `GLTFLoader` and meshopt | +29 kB | **Yes, when the art comes from outside code.** Our eight models are 33 kB gz that way, against 5.5 kB as code. |
| [three.quarks](https://www.npmjs.com/package/three.quarks), particles | +37 kB | Later: 12 emitters in one draw call. First our own pool, since `part()` already draws hundreds at once. |
| three-nebula, particles | +17 kB | No reason to prefer it. |
| [postprocessing](https://www.npmjs.com/package/postprocessing), glow | +14 kB | No: it does not accept Three.js 0.188 yet, and glow took 18 draws of the screen for one ball. Our halos take one. |
| camera-controls | +11 kB | No: `td-camera` needs two gestures inside bounds. |
| GSAP, anime.js, tween.js | 28, 18, 4 kB | No: ours is 0.7 kB. GSAP has its own licence, not an open one. |
| koota, bitECS, miniplex | 11, 5, 4 kB | No: see the speed above. |
| honeycomb-grid | 4 kB | No: our hexagons are whole numbers and tested. |

**A trap, found by trying:** a GLB with a picture inside loses the picture under our policy, in both browsers, with only a line in the
console. Three.js reads the picture through a `blob:` address, and `connect-src 'self'` refuses it. Adding `blob:` there cures
it, and so does a picture kept beside the model. The first is a change to the contract's policy (T3), not needed while
models are coloured by vertex, as ours are.

Free art on hexagons, both CC0 (read as search summaries; check the licence in the download): [Kenney's Hexagon Kit](https://kenney.nl/assets/hexagon-kit) (GLB, over 70 pieces) and
[KayKit's Medieval Hexagon Pack](https://kaylousberg.itch.io/kaykit-medieval-hexagon) (over 200). Their style is not our lamplit one.

## Proposal `[A]`

**Keep:** the platform's seams, Three.js on WebGL, the rules in whole numbers, models in code, own sound.
**Do not add now:** a physics engine, an ECS, a tween package, WebGPU, glow over the whole screen, another 3D engine.

Refactor in this order, each its own packet, with no change the player can see except where said:

| # | Packet | Tier | Cost | What | Before |
| --- | --- | --- | --- | --- | --- |
| 1 | `td-levels` | T2 | S | A level holds its map, waves, gold and lives; several gates; roads that join. The bot's game stays the same, step for step. A game under way from an older version is dropped. | `td-content`, M10 |
| 2 | `td-parts` | T2 | M | One look for each tower and enemy in one place, required by its type, with no `else`; the view split by what it draws, and able to go; `game.ts` split into the game, its panels and its clock. | `td-feel`, `td-camera` |
| 3 | `game-sound` | T2 | S | `game-ui`'s sound plays recorded sounds and music, with a volume for each group, a limit on voices, and names of a game's own. | `td-feel` |
| 4 | `game-frame`, with a boundary check for games | T2 | S | As decided in M8; and `rules` may import only `rules` and `content`, never the picture or Three.js. | a fourth game |
| 5 | `game-delivery`, `game-ui-frame` | T2 | S, M | As decided in M8. | a fourth game |

A shared package for 3D games waits for a second 3D game: what both need is then known (ADR-0014 keeps engines out of the platform).

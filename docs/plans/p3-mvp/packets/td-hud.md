# Packet td-hud: the HUD of Thủ Thành

- **Milestone:** M9 of the [P3 plan](../plan.md), stage 3; REQ-GAMES-031, REQ-GAMES-021.
- **Tier:** T2. Chosen by the owner: [Q-061](../../../questions.md#q-061-what-is-the-hud-of-thủ-thành-drawn-with) to
  [Q-065](../../../questions.md#q-065-what-does-the-pause-look-like), and
  [Q-067](../../../questions.md#q-067-how-large-is-the-hud) to
  [Q-069](../../../questions.md#q-069-which-look-does-the-hud-take). No new package.
- **Worker:** the master builds; a `reviewer` at effort high reads the change `[A]`.
- **Depends on:** `whole-screen`, `td-camera`. `td-act`, `td-numbers`, `td-screens`, `td-bosses` and `td-coop` put their
  things into it.
- **Asked:** the owner, 2026-12-30: "hãy thiết kế 1 hệ thống HUD đầy đủ" (design a complete HUD system).

## Goal

What one sees while playing is one world: lives, gold, waves, time, the coming wave, the camera and the pause, soft and
modern, at a size a thumb finds on any phone. What comes later adds a line to a list, not a new layer.

## Read first

[Screens](../../../product/games/hex-defense.md#screens); [the
design](../../../research/2026-12-30-a-hud-of-its-own.md), 3 and 4; [what was tried
since](../../../research/2026-12-30-a-hud-before-code.md), 4 to 7; [the
scene](../../../architecture/hex-defense.md#6-the-scene).

## How it is made

```text
 state, settings, view ──► what.ts ──► a list of things: place, words, picture, order, whether it can be pressed
                                        │
 glass, insets, measure ─► where.ts ────┴─► the same list with a box for each
                                        │
                             ┌──────────┴──────────┐
                          paint.ts              press.ts
                    Three.js, its own layer   real buttons, unseen
```

`what.ts` and `where.ts` know neither Three.js nor the page, so what the HUD says and where it stands is tested in Node,
on every screen, in every state.

## Decisions

| # | Point | Proposal `[A]` |
| --- | --- | --- |
| H1 | A list, not a drawing | The game says what is on the screen; one place decides where; one draws; one takes touches and keys. All four read the same list, so what is seen, pressed and spoken cannot differ. |
| H2 | Places | The six of Q-068, as data for upright and sideways. A thing names its place and its rank; where there is no room the lowest rank folds into one tile. |
| H3 | One measure | From the glass, and the setting. The camera's cells, its "from afar" and the 44 points of a finger use the same one. |
| H4 | When it is drawn | When the list, the glass or the hour changes, or something moves. Not for every picture. |
| H5 | A layer of its own | One more canvas over the land. If the owner's phone says it costs more than drawing both in one, one word changes it. |
| H6 | Letters | Nunito (OFL), 600 and 800, about 44 kB, in place of Be Vietnam Pro in this game, which keeps the fonts under their budget. Drawn by the browser into one picture, at the size the glass shows them. No text under 12 points of the HUD's measure. |
| H7 | What is loaded when | The kit and what one plays with: at once. Pause and settings: once the first picture stands. The title, the islands and the result come with `td-screens` in the second file. |
| H8 | What goes | The numbers above, the panel's head, the row of camera buttons and the drawer's own look, with their styles. The panel for building stays as it is until `td-act`. |
| H9 | Without WebGL for it | If its layer cannot be made or is lost, the real buttons show themselves, plain. Nobody is locked in. |
| H10 | Shapes | One square for each shape; the graphics card works out its round corners, slope of colour, light along the edge and shadow. So all between two models is one draw, and smooth at any size. |
| H11 | A press | A spring: down to 0.91 (a wide button 0.955) in about 80 ms, back in 250 with 1% over. A quick tap stays down for 80 ms, or the eye misses it. With less motion the shadow alone draws in. The browser's own highlight, its menu and choosing text are off. |
| H12 | The page that measures | `tools/try.ts` measures with the HUD on, and writes down when the page was hidden. |

## The look

Values of the trial the owner accepted `[A]`. A face runs from the first colour above to the second below.

| | Sữa (default) | Kính đêm | Kẹo |
| --- | --- | --- | --- |
| Plate, to read | `#ffffff` `#f0edfb` | `#3a3068` `#251d49`, 82% | `#5f50d6` `#4a3bbb`, 96% |
| Tile, to press | `#ffffff` `#e6e0fa` | `#64589f` `#443a7c`, 92% | `#7767f2` `#5643dc` |
| Words, words beside | `#2f2654` `#6a6190` | `#ffffff` `#cfc8ee` | `#ffffff` `#e6e1ff` |
| Gold, too dear | `#9a5600` `#c22b4d` | `#ffd98a` `#ffabb8` | `#ffe08f` `#ffc2cb` |
| Track, still to come | `#ddd7f0` `#cfc8e8` | `#5a5088` `#6f64a4` | `#3d2fa0` `#8a7df0` |
| Shadow | `#2a1748`, 34% | `#120a28`, 40% | `#1c0f4a`, 38% |

In all three: what to do next `#ffd166` to `#ff9f43` with `#4a2300` on it and an amber shadow; selling `#ff7d8c` to
`#e2486a`. The corner of a tile is a third of its radius. A plate has two shadows, a wide one for its height and a close
one for its weight. A price hangs under its tile on a small plate; of several choices the chosen one grows and none is
dimmed. Over a covered land (`#1d1240`, 56%) words are white. What misses 4.5 to 1 in any palette is changed, not
excused: the trial's white on red is one.

## Paths you may change

`games/hex-defense/client/`, `test/` and `tools/` of the game, its `game.json`, `apps/play/e2e`,
`docs/architecture/hex-defense.md`, `docs/product/games/hex-defense.md`, this packet, the plan and its log.

## Done when

- On 360 × 640, 412 × 763, 640 × 1186, 844 × 390, 768 × 1024 and 1280 × 760, with and without a notch, with everything
  on at once: no two things overlap, nothing lies under the notch, whatever can be pressed is 44 points or more. A test
  over the lists, and pictures for a person.
- The HUD hides at most 20% of 412 × 763 before a wave, and at most 26% with all of it.
- Every button by touch, mouse and keyboard; what is spoken is what is seen; words stand out by 4.5 to 1, at every hour.
- Each palette, chosen in the settings, is there at once and after opening the game again. The first time it is Sữa.
- A press is seen on a quick tap too, and the browser lays nothing over it: checked in the page, then on the owner's
  phone.
- While a wave runs and no number changes, the HUD is not drawn. A test counts.
- On the owner's phone, the valley with the HUD on: 60 pictures a second in the middle; how much is left is written
  down.
- The script stays under 220 kB, fonts under 70 kB, or the owner is asked.
- Ten levels opened and left: nothing stays on the graphics card.
- `pnpm verify`, `pnpm conformance hex-defense`, the game's e2e.

## Report

Built 2026-12-30. **Still to come: the owner's phone,** with the HUD on, both ways of layering, "back" and the notch.

| Script, gzip | |
| --- | --- |
| Before the first picture | 208 kB of 220 |
| Beside it: what reads the models | 21 kB |
| After it: the settings | 1 kB |
| Fonts | 46 kB of 70 |

- **All of it was 227 kB at first,** 7 more than allowed. What reads the models went into a file of its own, loaded at
  the same time, since the game can begin with plain shapes. A phone still loads 230 kB in the end, 17 more than before.
- **The HUD hides** 20% of 412 × 763 before a wave, 22% while the first line says what to do, and at most 26%. With four
  kinds of enemies the plate was larger; now the wave's name stands beside them and the button below.

| Changed from the trial | Why |
| --- | --- |
| Milk's grey words on what is off; the red of selling with dark words; night's plate 90% dense, candy's faces darker | 4.5 to 1 |
| The veil over the land 70%, not 56% | white words at noon |
| The camera's buttons two by two on a low glass, beside time on a very low one | one above the other there was no room |
| With four kinds of enemies the wave's name stands beside them, the button below | the last count lay under the button |
| "Chơi lại" (play again) asks "Bỏ ván này?" once more, and half a second must pass | one touch, or two at once, would lose a game `[A]` |
| `"orientation": "any"` in `game.json` | the HUD stands on a phone held sideways too `[A]` |
| "Wave n is over" goes after six seconds | it would stay until the next wave `[A]` |

**Not here:** the title, the islands and the result (`td-screens`); buttons at the chosen cell (`td-act`). The panel for
building and the end of a game are the old ones in the new colours.

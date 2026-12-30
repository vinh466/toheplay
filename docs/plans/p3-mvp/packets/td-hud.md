# Packet td-hud: the HUD of Thủ Thành

- **Milestone:** M9 of the [P3 plan](../plan.md), stage 3; REQ-GAMES-031, REQ-GAMES-021.
- **Tier:** T2. Chosen by the owner: [Q-061](../../../questions.md#q-061-what-is-the-hud-of-thủ-thành-drawn-with) to
  [Q-065](../../../questions.md#q-065-what-does-the-pause-look-like); open:
  [Q-067](../../../questions.md#q-067-how-large-is-the-hud),
  [Q-068](../../../questions.md#q-068-where-does-each-thing-of-the-hud-stand). No new package.
- **Worker:** the master builds; a `reviewer` at effort high reads the change `[A]`.
- **Depends on:** `whole-screen`, `td-camera`. `td-act`, `td-numbers`, `td-screens`, `td-bosses` and `td-coop` put their
  things into it.
- **Asked:** the owner, 2026-12-30: "hãy thiết kế 1 hệ thống HUD đầy đủ" (design a complete HUD system).

## Goal

What one sees while playing is one world: lives, gold, waves, time, the coming wave, the camera and the pause, drawn in
the land's own light, at a size a thumb finds on any phone. What comes later adds a line to a list, not a new layer.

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
| H6 | Letters | Drawn by the browser into one picture, at the size the glass shows them. No text under 12 points of the HUD's measure. |
| H7 | What is loaded when | The kit and what one plays with: at once. Pause and settings: once the first picture stands. The title, the islands and the result come with `td-screens` in the second file. |
| H8 | What goes | The numbers above, the panel's head, the row of camera buttons and the drawer's own look, with their styles. The panel for building stays as it is until `td-act`. |
| H9 | Without WebGL for it | If its layer cannot be made or is lost, the real buttons show themselves, plain. Nobody is locked in. |
| H10 | The page that measures | `tools/try.ts` measures with the HUD on, and writes down when the page was hidden. |

## Paths you may change

`games/hex-defense/client/`, `test/` and `tools/` of the game, its `game.json`, `apps/play/e2e`,
`docs/architecture/hex-defense.md`, `docs/product/games/hex-defense.md`, this packet, the plan and its log.

## Done when

- On 360 × 640, 412 × 763, 640 × 1186, 844 × 390, 768 × 1024 and 1280 × 760, with and without a notch, with everything
  on at once: no two things overlap, nothing lies under the notch, whatever can be pressed is 44 points or more. A test
  over the lists, and pictures for a person.
- The HUD hides at most 20% of 412 × 763 before a wave, and at most 26% with all of it.
- Every button by touch, mouse and keyboard; what is spoken is what is seen; words stand out by 4.5 to 1, at every hour.
- While a wave runs and no number changes, the HUD is not drawn. A test counts.
- On the owner's phone, the valley with the HUD on: 60 pictures a second in the middle; how much is left is written
  down.
- The script stays under 220 kB, fonts under 70 kB, or the owner is asked.
- Ten levels opened and left: nothing stays on the graphics card.
- `pnpm verify`, `pnpm conformance hex-defense`, the game's e2e.

## Report

The phone's numbers with both ways of layering; what the script weighs in each file; what of the trial was changed and
why.

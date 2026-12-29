# Packet td-parts: the picture, the panels and the clock apart

- **Milestone:** M9 of the [P3 plan](../plan.md), stage 1; REQ-GAMES-021, REQ-GAMES-030.
- **Tier:** T2. Decided:
  [Q-034](../../../questions.md#q-034-what-do-we-refactor-before-growing-and-which-packages-come-in),
  [ADR-0017](../../../decisions/0017-grow-by-roles-and-rooms.md).
- **Worker:** the master builds; a `reviewer` at effort high reads the change `[A]`.
- **Depends on:** `td-levels`. `td-settings`, `td-world`, `td-camera`, `td-act` and `td-feel` stand on it.
- **Asked:** the owner, 2026-12-29: "ok xong thì merge rồi làm tiếp td-parts nhé" (when it is done, merge, then go on
  with td-parts).

## Goal

Whoever adds a tower or an enemy writes its numbers and its look, and is told by the compiler if one is missing. The
picture can be put away and leaves nothing behind. Each part of the page can be read and changed without the others.
Nothing new to see in the game.

## Read first

[Parts](../../../architecture/hex-defense.md#1-parts), [Flow and
clock](../../../architecture/hex-defense.md#2-flow-and-clock), [The
scene](../../../architecture/hex-defense.md#6-the-scene); [the four parts under two
pages](../../../architecture/packs-and-studio.md#3-the-four-parts-under-two-pages-td-studio).

## Decisions

| # | Point | Proposal `[A]` |
| --- | --- | --- |
| P1 | One look | A file for each tower and each enemy in `client/scene/`. A list from every kind to its look, required by the type, so a kind without one does not compile. No `else` in the picture asks for a kind. |
| P2 | What a tower's look holds | Its lamp; its shot: shape, colour, arc, light, burst; and for each level what stands still, what turns to its aim, how high it is, where its lamp hangs. Only what something draws now: far shapes come with `td-world`, falls with `td-feel`. |
| P3 | As many looks as levels | A test compares them with the numbers in `content/`, since a list's length is no type. |
| P4 | The scene takes a renderer | The page makes one and keeps it; a scene is made for a level and gives back all it made. A phone allows few of them, and the Studio shows more than one land after another. |
| P5 | It leaves nothing | Counted at WebGL, not by Three.js: what was made less what was deleted. All goes but the shaders for shadows, which are the renderer's own. A level is opened, drawn and left ten times, in Chromium and WebKit, with the runner of `td-levels`. |
| P6 | Room for all | A crowd's room is a tower on each free cell of the level, and the largest wave a level may have. Before, a hundred towers of one kind and level, and the rest was not drawn, without a word. Only what is filled is sent to the card, so room costs memory, not time. |
| P7 | The panels | In `client/ui/`: the numbers above, the panel below, the cell under the keys. They are given what they show and say what was asked; they hold no state of the game. |
| P8 | The flow | `client/game.ts` keeps the state, gives commands, keeps the save, and is the only one that knows the others. Its clock and the asking for frames are files of their own. |
| P9 | The borders | A test of the game reads every import and compares it with the table of [Parts](../../../architecture/hex-defense.md#1-parts). `rules/`, `content/` and `sketch/` are also compiled without the browser's names, and use of `Math` only what every engine computes alike. In the game's own folder, since a game is built from there alone (ADR-0014). |
| P10 | Left out | Leaving a level while playing, and more levels: `td-screens`. The player's settings: `td-settings`. Squares of land, one picture of colours: `td-world`. |

## Paths you may change

`games/hex-defense/`, but in `rules/`, `content/` and `sketch/` nothing that changes what comes out;
`docs/architecture/hex-defense.md`, `docs/architecture/packs-and-studio.md`, this packet, the plan and its log.

## Done when

- The picture is the same, byte for byte, as before the change: four moments of the first level by day, at dusk and at
  night, with a chosen cell and without, while the hour turns, and with shots, bursts and slowed enemies. Compared on
  one machine; the result goes in the log.
- A tower or an enemy added to `content/` without a look does not compile: tried, and in the log.
- A level with a tower on every free cell shows them all; a test fails if room is less.
- Ten times opened and left, nothing of a level stays on the graphics card, in both engines.
- Each border has been broken once in a copy, and the test failed.
- The page behaves as before: the game's e2e passes unchanged, and so do the known games and their fingerprints.
- What a phone loads is no more than 2 kB larger. `pnpm verify`, `pnpm conformance hex-defense` and the e2e pass.

## Report

What moved where; sizes; what `td-settings` and `td-world` should know.

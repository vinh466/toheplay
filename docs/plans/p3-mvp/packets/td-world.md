# Packet td-world: the land from the packs, at any size

- **Milestone:** M9 of the [P3 plan](../plan.md), stage 2; REQ-GAMES-021, REQ-GAMES-012.
- **Tier:** T3 for its build packages, settled by the owner in
  [Q-036](../../../questions.md#q-036-whose-models-does-thủ-thành-use); T2 for the rest.
- **Worker:** the master builds; a `reviewer` at effort high reads the change `[A]`.
- **Depends on:** `td-parts` (the scene, the looks), `td-sketch` (heights, rivers). `td-camera`, `td-art`, `td-light` and
  `td-studio` stand on it.
- **Asked:** the owner, 2026-12-29: "ok xong thì merge rồi làm tiếp td-world nhé" (when it is done, merge, then go on
  with td-world).

## Goal

Any of the sixteen lands is drawn whole, with its heights, rivers, bridges, woods and houses, from free models in our
colours, and costs a phone what is on the screen, not what the land is large. A script says what a picture costs, and
fails when it costs too much.

## Read first

[Grid, maps, levels](../../../architecture/hex-defense.md#4-grid-maps-levels), [The
scene](../../../architecture/hex-defense.md#6-the-scene),
[Files](../../../architecture/hex-defense.md#8-files-models-and-sound),
[Speed](../../../architecture/hex-defense.md#11-speed); [the budgets](../../../product/games/hex-defense.md#budgets);
[what the trial measured](../../../research/2026-12-28-large-maps-and-co-op.md).

## Decisions

| # | Point | Proposal `[A]` |
| --- | --- | --- |
| W1 | Source | KayKit's Medieval Hexagon Pack 1.0, CC0, from its author's repository at one commit. Only the files used are checked in, with the licence as it came. `assets/credits.json` names page, author, licence, day read, and the fingerprint of each file; a file without an entry fails a test. |
| W2 | Packages | `@gltf-transform/core`, `@gltf-transform/extensions` and `meshoptimizer`, all MIT, for the developer's machine only. **No image reader:** the pack colours by 32 plain squares, so a corner's place in the picture already names its colour. `@gltf-transform/functions` was planned too; it brings an image reader with it, and is not needed. |
| W3 | Baking | `tools/bake.ts`: each piece near and, where it is heavy, far; no normals, since faces are flat; a corner holds its column and its shade. The result, one `.glb`, is checked in. A test bakes again and compares. |
| W4 | Colours | One picture, 128 × 32, for every paint, ours and the pack's. Hour and season change the picture, never a corner. |
| W5 | A level's file | Two marks more in `land`, `~` a river and `=` a bridge; and beside it `heights`, rows of digits, `slopes` and `rivers`. All are written out by the tool and only checked by the game, since heights alone do not say everything: two slopes back to back look level. Each may be left out, and then the land is flat. `look`: the season, and from which wave which hour. |
| W6 | The rules stay flat | They read none of W5; known games keep their fingerprints. The hash of the first level changes with its `look`, so a game under way there starts again, once. |
| W7 | Land | Merged in squares of about 45 cells, near and far; a wall that a neighbour hides is not made, or the heaviest picture has 7% more triangles. A river's bed is open to the sea below, so rivers lie at the sea's height, and a file with one higher up is refused. |
| W8 | Water | One plane, coloured by how far the land is, counted once when a level opens. |
| W9 | Shadows | One square around the land, drawn again when something is built, changed or sold, or the screen has a new size. The sun stands still, so the hour needs none. Enemies get a soft disc. |
| W10 | Towers and the keep | From the pack where one fits: arrow and cannon; the frost tower and the lamps stay ours. All keep their levels apart at a glance, as now. |
| W11 | Houses | Now and then on a wood cell beside another. Only in the picture; in the file such a cell is wood. |
| W12 | Loading | Land and towers in one file. The game waits for it at most 1.5 seconds, and not past the sixth second of the page, since the hub gives up at the tenth; then starts with plain shapes; when the file comes, the scene is made anew in the game under way. If it does not come, they stay. |
| W13 | The measuring script | Counts calls and triangles of the first level and all sixteen lands, whole, with 40 towers and 150 enemies, at 360 × 640; fails at a fifth over, or when the page complains. Times three of them, the first, the largest and the busiest, with the CPU six times slower, and only writes these down. It also takes a picture of each land and hour. |
| W14 | Heights | One function for every point of the ground, held against the drawn pieces by a test: the pack's slopes and bridges are curved. |
| W15 | Left out | Moving the view: `td-camera`; until then the whole land is shown, so a large one is small. Lamplight on the ground: `td-light`. Lands for friends: `td-coop`. New levels in the game: `td-content`. |

## Paths you may change

`games/hex-defense/` (in `rules/` only the reading of a level's file), the lockfile, `docs/architecture/hex-defense.md`,
`docs/architecture/packs-and-studio.md`, `docs/product/games/hex-defense.md`, this packet, the plan, the roadmap and the
log.

## Done when

- The sixteen lands and the first level are drawn by day, dusk and night without a hole, a step in a road, or water
  that runs uphill: a test counts the sides of every cell, and a person looks at a picture of each.
- Slopes, bridges and rivers of every sketch are the same from the level's file as from the sketch.
- The known games keep their fingerprints.
- Baking again gives the same file, to the byte, on the same versions.
- The budgets hold for calls, triangles and what is loaded; the script and the models are in the table of the page.
- A level left leaves nothing, in both engines, the file's models included.
- With the file missing, the first wave can be played.
- Each rule has been broken once in a copy, and a check failed. `pnpm verify`, `pnpm conformance hex-defense`, offline
  play included, and the e2e pass.

## Report

What a picture costs on each land; sizes; what `td-camera` and the owner's phone must still show.

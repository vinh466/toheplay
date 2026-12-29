# Packet td-sketch: from a sketch to the cells of a level

- **Milestone:** M9 of the [P3 plan](../plan.md), stage 1; REQ-GAMES-021, REQ-GAMES-030.
- **Tier:** T2. Decided: [Q-042](../../../questions.md#q-042-how-are-maps-made),
  [ADR-0016](../../../decisions/0016-levels-as-packs-and-a-studio.md).
- **Worker:** the master builds; a `reviewer` at effort high reads the change `[A]`.
- **Depends on:** `td-levels`. `td-world`, `td-studio` and `td-content` stand on it.
- **Asked:** the owner, 2026-12-29: "ban merge va lam tiep di" (merge it and go on), of the tool that makes a map from
  a sketch.

## Goal

Whoever makes a map paints land and sets a few points; a tool makes clean cells from them, or says what is wrong and
where. The same sketch gives the same map on every machine. Nothing new to see in the game.

## Read first

[Grid, maps, levels](../../../architecture/hex-defense.md#4-grid-maps-levels); [a
pack](../../../architecture/packs-and-studio.md#2-a-pack).

## Decisions

| # | Point | Proposal `[A]` |
| --- | --- | --- |
| S1 | Where it lives | `games/hex-defense/sketch/`, beside the rules. It may import the rules; nothing a phone loads imports it. A build leaves `draft` out of the levels. |
| S2 | The same everywhere | Only the four operations and whole numbers' bits, which every engine computes alike: no sine, no root. The design said "computes with fractions, which two machines may round differently"; so the Studio would have warned for no reason. |
| S3 | A sketch is data | Rows of text in the same frame as the level's land, a digit for the height of land, a space for sea; points as a column and a row; and a few numbers. No code, so the Studio can edit it and a file can hold it. |
| S4 | What is painted stays | A second drawing may say of a cell: free, wood or rock. The tool decides only where nothing is painted; a road or river goes round it, unless its maker set a point there. |
| S5 | A coast | A cell of land has one stretch of water beside it, of four sides at most: that is what the pieces of the packs can draw. Specks go, holes of one cell are filled. A road's points and what lies around them stay. |
| S6 | Rivers | From point to point, from or to the sea. A river that reaches another ends in it. |
| S7 | Roads | From point to point with no sharp turn. A river is crossed square on; the sea on straight bridges, if the sketch allows bridges. A road joins another at the point the maker sets, and nowhere else; from there it follows it. Two roads of one gate share their way as long as their points are the same, and then each goes its own. They never join or split on a bridge. |
| S8 | Heights | Counted now, because they turn a road aside: with `td-world` alone every road would move again. Flat at the sea and at rivers; a road climbs only where it runs straight, and roads that meet have one height there. A level's file gets them with `td-world`, which draws them. |
| S9 | A river in a level's file | Cells of no land, as the sea, until `td-world` gives them a mark. The sketch knows better. |
| S10 | A fault | A code and its place, as in `td-levels`. A land that does not work gives faults and no cells; the tool never throws. |
| S11 | What is there to use now | `pnpm --filter @toheplay/game-hex-defense draw` draws every sketch again, prints what changed, and seals the levels. |
| S12 | The lands of the trial | The sixteen for one player are kept as sketches with what came of them, as text, so that a change of the tool shows in a pull request. They are where `td-content` begins; they have no waves yet, so they are no levels. |
| S13 | Left out | Lands for friends (turned thirds, whose land, a boss's road across others): `td-coop`. Houses, kinds of trees, islets out at sea: `td-world`. A page to draw on: `td-studio`. |

## Paths you may change

`games/hex-defense/` (`sketch/` new), `docs/architecture/hex-defense.md`, `docs/architecture/packs-and-studio.md`, this
packet, the plan and its log. Not the step of the rules, not the picture.

## Done when

- The first level has a sketch that gives it back, cell for cell; its hash and the known games do not change.
- All sixteen lands are drawn without a fault, pass the checks of a level, and a machine plays each to its end.
- On each: the coast is as S5 says, every road passes its points, no turn is sharp, a river is crossed square on, a
  bridge is straight, no two roads touch but where they join or split, a road has no step in it, and nothing stands on
  a road.
- The same sketches give the same cells in Node, Chromium and WebKit, on every pull request.
- Each fault has a test with a sketch that has just that fault, and no sketch, however broken, makes the tool throw.
- A land of 200 cells is drawn in less than 200 ms and one of 700 in less than 1 s, on the developer's machine.
- What a phone loads has no sketch in it and is no larger. `pnpm verify`, `pnpm conformance hex-defense` and the game's
  e2e pass.

## Report

What the sixteen lands showed about the form; times; what `td-world` and the Studio should know.

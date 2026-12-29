# Packet td-levels: a level is one checked file

- **Milestone:** M9 of the [P3 plan](../plan.md), stage 1; REQ-GAMES-018, REQ-GAMES-030.
- **Tier:** T2. Its form was decided with [ADR-0016](../../../decisions/0016-levels-as-packs-and-a-studio.md).
- **Worker:** the master builds; a `reviewer` at effort high reads the change `[A]`.
- **Depends on:** nothing. Everything else of M9 stands on it.
- **Asked:** the owner, 2026-12-29: "ổn nha, nói là MVP k phải là nhanh mà ẩu, và cần nghiên cứu thiết kế triển khai đủ
  chắc để mở rộng nữa nhé" (fine; an MVP does not mean fast and careless, and the research, design and building must be
  solid enough to grow).

## Goal

The rules know no map and no wave by name: they are given a level. A level is a file that can be read, checked and named
by its content, with roads that join and split. The first level plays as before, step for step.

## Read first

[State, commands, events](../../../architecture/hex-defense.md#3-state-commands-events), [Grid, maps,
levels](../../../architecture/hex-defense.md#4-grid-maps-levels), [Paths](../../../architecture/hex-defense.md#5-paths);
[a pack](../../../architecture/packs-and-studio.md#2-a-pack).

## Decisions

| # | Point | Proposal `[A]` |
| --- | --- | --- |
| L1 | The land | Rows of text, as today, odd rows half a cell to the right; a space is sea. The marks `S` and `E` go: a gate and its ways say where they are. |
| L2 | A gate | A cell and one or more ways. A way is a string of digits, each the direction of one step (0 to 5), so it cannot have a gap. All ways of a level end in one cell, the keep. |
| L3 | A road that splits | A gate with two ways. The number of an enemy in its group picks the way, so every phone picks the same. |
| L4 | Who is nearest | Towers count what is left to the keep, not what has been walked. With one road it is the same. |
| L5 | The name by content | SHA-256 of the whole file but `hash` and `draft`, written in one fixed way. Not only of what the rules read, as the design first said: a changed name or picture must be a new file too. |
| L6 | What a file holds | Only what something reads now. Heights, hours, whose land, last forms and strengths each come with the packet that reads them. Until `packs` ships no file leaves the repository, so version 1 may still grow. |
| L7 | A fault | A code and its place, never a sentence: the Studio has the words. |
| L8 | The version of the rules | A whole number in `rules/`. A save holds it with the level's name and hash; a game from another is dropped with one line, the speed is kept. |
| L9 | The same game everywhere | A small runner of the game's own plays its known games in Chromium and WebKit. `pnpm conformance` calls it for every game that has one, so it runs on every pull request. |
| L10 | Left out | The tool that turns a sketch into cells: a packet of its own, `td-sketch`, right after this one. A second level, a screen to choose one, any new look. |

## Paths you may change

`games/hex-defense/` (its `package.json` too: Playwright from the catalog, for L9), `pnpm-lock.yaml` for that line,
`scripts/conformance.ts`, `docs/architecture/hex-defense.md`, `docs/architecture/packs-and-studio.md`, this packet, the
plan and its log.

## Done when

- **The old game is the same game:** written in the old form, its last state has the fingerprint it had (1221955660),
  and so has every hundredth step on the way.
- **The form holds:** all twenty lands of the last trial, with joined roads, split roads and three players' gates, are
  written in it, read again as the same cells and roads, and played to the end by a machine. Done in a scratch folder;
  the result goes in the log.
- Each fault has a test with a file that has just that fault, and no file, however broken, makes the reader throw.
- A test level with two gates that join and one that splits is among the known games.
- The known games give the same fingerprints in Node, Chromium and WebKit, on every pull request; a changed game with an
  unchanged version of the rules fails, and says what to do.
- A save of today loses its game and keeps its speed, with a line; a save of a changed level too.
- The picture of the first level is the same, pixel for pixel, on one machine. `pnpm verify`, `pnpm conformance` and the
  game's e2e pass.

## Report

What was built; what the twenty lands showed about the form; sizes; what the next packet should know.

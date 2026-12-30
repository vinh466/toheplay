# Packet td-art: monsters that walk and fall

- **Milestone:** M9 of the [P3 plan](../plan.md).
- **Tier:** T2. The packs are settled ([Q-036](../../../questions.md#q-036-whose-models-does-thủ-thành-use)); no new
  dependency, no change of the contract.
- **Worker:** the master builds; a second reader reads the change before the pull request `[A]`.
- **Depends on:** `td-world` (the step that bakes, the paints, the light).
- **Asked:** the owner, 2026-12-30, in chat: "ngon, tiếp đi" (nice, go on), after `td-act` was shown with this packet
  named as the next.

## Goal

Each kind of enemy is a creature one knows by its outline on a phone. It walks as fast as it moves and falls when it is
beaten. A phone loads little for it and draws as many as before.

## Read first

[The picture](../../../product/games/hex-defense.md#budgets) and its budgets; [files: models and
sound](../../../architecture/hex-defense.md#8-files-models-and-sound).

## Decisions

| # | Point | Proposal `[A]` |
| --- | --- | --- |
| M1 | Who is who | Walker: the slime. Runner: the small dinosaur. Brute: the demon with a club. Shell: the ball of spikes. As in the demo the owner saw; at the size of a phone they differ by outline, not by colour alone. The ghost and the bosses come with their own packets. |
| M2 | Files | One small file for each kind, loaded with the land for the kinds the level has. A level never waits for a monster it does not show. |
| M3 | No skeleton on the phone | The bones' places at each moment lie in a small table; the graphics card looks them up. One draw for each kind, however many. A corner follows two bones at most. |
| M4 | Walking | The step follows the way gone, not the clock: feet do not slide, frost slows them, a pause stops them. They are not in step with each other. |
| M5 | Falling | Of the picture alone; the rules only say who it was. It falls, lies for a quarter of a second and sinks. At most 40 lie there. |
| M6 | Reduced motion | They go along their road without moving their legs, and are gone at once, without fall or burst, as before. |
| M7 | Near and far | Two shapes in one file, chosen where the land chooses its own. |

## Paths you may change

- `games/hex-defense/`: `client/scene/`, the pictures of the HUD, where the flow loads the models, `assets/`, `tools/`,
  `test/`; in `rules/` only what the event of a fall says.
- `docs/product/games/hex-defense.md`, `docs/architecture/hex-defense.md`, this packet, the plan and its log.

Not the numbers of `content/`, the rules' step, or the bosses.

## Done when

- **Baking again gives the same files,** to the byte; each source has its page, its licence and its fingerprint.
- **A round of walking** is as long as the way it covers, for each kind; at each moment it stands on the ground.
- **A fall** plays, lies, sinks and is gone, and then nothing more is drawn for it; none with reduced motion.
- **A file that does not come** leaves a plain body, and the others are as they should be.
- **Nothing is left** on the graphics card after ten levels, in Chromium and WebKit.
- The budgets hold for the first level and the sixteen lands with 150 enemies.
- Conformance, `pnpm verify` and the game's end-to-end tests pass; pictures by day and by night are in the report.

## Report

Built 2026-12-30. **Still to come: a real phone**, for the pictures a second with the last wave.

| | Walker | Runner | Brute | Shell |
| --- | --- | --- | --- | --- |
| File, kB (packed) | 8 (6) | 21 (18) | 28 (24) | 13 (10) |
| Triangles near, far | 620, 200 | 918, 259 | 900, 300 | 799, 280 |
| Bones in the table, in the pack | 3, 8 | 15, 43 | 26, 43 | 3, 8 |

| Budget | Target | Now | Before |
| --- | --- | --- | --- |
| Script before the first picture, packed | 220 kB | 217 | 216 |
| Models, packed | 500 kB | 210 | 152 |
| Draws, sixteen lands, the usual picture | 60 | 27 to 50 | 27 to 50 |
| Triangles with 150 enemies, the picture that draws the shadows again | 350,000 | at most 332,000 | at most 396,000 |
| Script of a picture, CPU 6 times slower | 30 ms | 13 to 14, the slowest 23 | 11, the slowest 21 |

- **Two bones for a corner, not four,** moves a corner by up to 15% of the body's size from where the pack has it, at the
  dinosaur's hips. It is not seen at the size one plays at.
- **Room for script is as tight as before.** The next packet that adds to the first picture must load something later.
- **Whose feet hold the ground:** the brute's are measured and tested. The slime and the ball hop and squeeze along, so
  theirs slip a little.
- **Left for later:** the game loads the monsters of its one level; `td-screens`, where one chooses a level, must ask for
  those of the chosen one.
- **Not here:** ice on a slowed enemy, recoil, hits, sound (`td-feel`); the ghost (its packet) and the bosses
  (`td-bosses`). An enemy still throws a soft disc, not its own shadow.

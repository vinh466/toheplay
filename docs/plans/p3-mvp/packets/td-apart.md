# Packet td-apart: the flow in parts, so that several can build at once

- **Milestone:** M9 of the [P3 plan](../plan.md).
- **Tier:** T2. Nothing new to see, no new dependency, no change of rules, save or contract.
- **Worker:** the master builds; a second reader reads the change `[A]`.
- **Depends on:** `td-feel`. `td-numbers`, `td-screens` and `td-light` stand on it.
- **Asked:** the owner, 2026-12-31, in chat: "bạn có thể orchestrator và giao cho các sub Agent cẩn thận phối hợp làm
  việc nha, tôi thấy thiết kế phần mềm khá tốt, duy trì tốt nó để làm việc multi Agent tốt nha" (you may orchestrate and
  give work to subagents, coordinating with care; I find the software design rather good, keep it so, so that several
  agents work well).

## Goal

`client/game.ts` is 844 lines, and each packet that is left would change it. Afterwards each has a file of its own to
change. And there is room again before the first picture: 219.5 of 220 kB are used.

## Decisions

| # | Point | Proposal `[A]` |
| --- | --- | --- |
| S1 | Parts | `game.ts` stays the one that knows all, and only joins them. Of its own file each: one game on one level (state, clock, scene, what a step did), acting on a chosen cell, and what lies over the land (pause, settings, their buttons). |
| S2 | One game on one level | Can go away and gives everything back, so that `td-screens` can open another without loading the page again. |
| S3 | How they talk | Each part is made with the few functions it needs, named by what they do. No part imports another, no bus of events, no shared object that all may change. |
| S4 | What comes later | Only what the game can do without: the words of the settings now come with their screen. Acting on a cell stays in the first file; as a file of its own it would save 4 kB, about 20 ms, and one could touch a cell in vain. |
| S5 | Room | Parts of Three.js's shaders that no material of the game takes in are left out of the build, 7 kB. |
| S6 | Left out | Leaving a level, any new screen: `td-screens`. |

## Paths you may change

`games/hex-defense/client/` (its top folder, words, imports elsewhere), its `vite.config.ts`, `games/hex-defense/test/`,
`docs/architecture/hex-defense.md`, this packet, the plan and its log.

## Done when

- Every walk in a real page, the conformance and the end-to-end tests pass without a change to what they expect.
- `game.ts` is half as long or less, about 400 lines, and no new part has more than 300.
- Script before the first picture, packed: at most 216 kB.
- One game after another on two lands leaves nothing on the graphics card and no listener behind.

## Report

Built 2026-12-31.

| | Before | Now |
| --- | --- | --- |
| `client/game.ts` | 844 lines | 412 |
| The parts | – | `acting` 244, `menus` 173, `play` 163, `showing` 149, `seeing` 110, `hearing` 66 |
| Script before the first picture, packed | 220 kB | 213 |

- **What the review found** (a second reader, before anything was pushed): the first list of shader parts held one that
  the plain material takes in, so the built game had no land, no towers and no keep, **and every check was green**: the
  walks build their pages another way, and the end-to-end tests did not read the console. Now a test looks into the
  shaders, and every end-to-end test fails when something could not be drawn, in any game.
- **What each packet may now change without meeting another:** `td-numbers` the rules, the scene and, on the glass, a
  file of its own that `showing.ts` asks; `td-screens` `menus.ts`, `game.ts` and the HUD's screens; `td-light` the
  rules and the scene.

# Packet td-slice: the tower defense's engine, on hexagons

- **Milestone:** M9 of the [P3 plan](../plan.md); REQ-GAMES-018; the gate REQ-GAMES-005.
- **Tier:** T3 for Three.js, decided by the owner (2026-12-28, [ADR-0014](../../../decisions/0014-a-frame-for-many-games.md)).
- **Worker:** the master builds; a `reviewer` at effort high reads the change.
- **Asked:** the owner, 2026-12-28, in chat: "cố định cho MVP, và định rõ từ đầu luôn là 1 ô ta sẽ làm hình lục giác"; "chưa
  cần quan tâm, tập trung engiene chạy đc đã".

## Goal

One map to play from start to end in the hub, on an engine that grows: rules, content and picture apart. What brings a
player back waits (owner, the same day).

## Decisions

| # | Point | Proposal `[A]` |
| --- | --- | --- |
| E1 | Cells | Hexagons, pointy side up, 7 × 11: from 43 × 42 px (far) to 45 × 45 (near) on a 360 × 640 phone, 1 to 2 px under the look's 44 at the far end; the owner accepts it or the map gets a column less. Axial coordinates in the rules, columns and rows only in the map's text. |
| E2 | The rules | Whole numbers, 20 steps a second, commands with a player. Not `@toheplay/rules`' `Rules` interface: a pure copy of the state at each step is waste at this rate. |
| E3 | The view | Three.js alone, `WebGLRenderer`, leaning 60°, everything numerous instanced. |
| E4 | Length | 5 to 6 minutes for a bot that wins, longer for a person: the short end of the owner's "5-20p". |
| E5 | Its dependency | In the game's own `package.json`, not in the catalog: a game's stack is its own. |
| E6 | Its design page | Written here with the slice; no `td-design` packet of its own. |
| E7 | Left out | More maps, stars, gifts, models, music, co-op. |

## Done when

- The game is won by a sensible bot and lost by a careless one; the same commands give the same game in Node, Chromium and
  WebKit.
- Conformance passes in both engines; an E2E test plays it from the shelf, offline, and back with the save synced.
- Size, save and script time are measured. The owner has tried it on a phone.

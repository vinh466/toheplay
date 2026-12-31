# Packet td-screens: from the way in to the end of a level

- **Milestone:** M9 of the [P3 plan](../plan.md); REQ-GAMES-022, REQ-GAMES-031.
- **Tier:** T2. The save grows; the contract, the rules and the numbers do not change.
- **Worker:** one builder in its own worktree, after its plan is approved; the master reviews, commits and joins it.
- **Depends on:** `td-act`, `td-apart`. Beside it run `td-numbers` and `td-studio`.
- **Asked:** the owner, 2026-12-30: "sau khi vào game từ hub thì toàn bộ flow sẽ do game kiểm soát và tạo cho user trải
  nghiệm 1 game đồng nhất vòng đời HUD hệ thống trọn vẹn luôn" (once one enters from the hub the whole flow is the
  game's, one consistent experience, the HUD's whole life cycle); the design was accepted the same day.

## Goal

One comes in, chooses an island, learns the first level by playing it, sees what comes with the next wave, and at the
end is told what happened and what to do next, all in the same game and without loading a page.

## Read first

[Screens](../../../product/games/hex-defense.md#screens) and [Levels](../../../product/games/hex-defense.md#levels);
[the design](../../../research/2026-12-30-a-hud-of-its-own.md#3-the-design); [the
flow](../../../architecture/hex-defense.md#2-flow-and-clock) and [the
HUD](../../../architecture/hex-defense.md#9-the-hud-panels-and-input); `text` of [a
pack](../../../architecture/packs-and-studio.md#2-a-pack).

## Decisions

| # | Point | Proposal `[A]` |
| --- | --- | --- |
| R1 | The way in | The very first time straight into level 1. After that the title: the last land behind it, "Chơi tiếp" with land and wave, the islands, settings, leave. |
| R2 | Islands | Islands in one sea, in the order of the campaign, each a small likeness of its own land, made from its cells and not from a picture. Won ones are bright with their lamps; closed ones say what opens them. Only levels that are in the game are shown, with one line that more are coming. |
| R3 | Another level | Another `play` in the same page; the land that is left gives everything back. A game under way on another level is asked about once before it goes: one game is kept, not one for each level. |
| R4 | The coming wave | A touch on its picture tells each kind's name, how many come, what it is good at and what stops it. From the same tables as the card, so it cannot say otherwise. |
| R5 | The end | Won: the lamps light one after the other, then the next island. Lost: which enemies got through, what stops them, and again. No blame, no count of attempts. |
| R6 | Lamps | The keep held; no life lost. The third, held at "Khó" (hard), comes with the strengths (`td-content`) and is not shown before. |
| R7 | The save | Version 3: the lamps of each level beside the game under way. A save of version 2 is read and goes on. |
| R8 | The lesson | Level 1 teaches by doing: one line at a time, at the place it speaks of, gone when it is done, and never again once the level was won. No slides, nothing blocked. |
| R9 | Keys | Every screen by keys and by a screen reader, as the rest. |
| R10 | Name and hint | `text` in the pack, Vietnamese and English; it does not count for the pack's name by content. |
| R11 | Loaded when | The title is in the first file only as far as its first picture needs; islands, the end and the lesson come after it. |
| R12 | Left out | The meter and its charts on the end (`td-numbers` gives them, the master puts them there), strengths, challenges, "Sổ tay" (a book of whom one has met). |

**What stands in the way today,** found while reading `td-apart`:

- `play` in `client/game.ts` is made once. A change of level needs one function: let go of the old, make the new, give
  the HUD its small map, take the size, tell all.
- The settings hold the first level's id, so "this map" would read and write its values.
- Which maps a choice holds for, and the line of text, stay from the level before.
- Models that come late go only to the open level, and `client/main.ts` loads only the first level's monsters.

## Paths you may change

`games/hex-defense/client/` but not `scene/` (what the islands need there, a new file `client/scene/islands.ts`),
`content/levels/*.json` for `text`, `rules/level.ts` for reading `text`, `test/`, `apps/play/e2e/hex-defense.spec.ts`.
Pages under `docs/` are the master's.

## Done when

- **A first-time player** is in level 1 without a choice; a returning one reaches the game under way with one touch.
- **Level to level** ten times, on lands of different size: nothing stays on the graphics card, no listener behind, the
  save right each time; also when one leaves in the middle of a wave.
- **A save of version 2** is read: settings, speed, the lamps of a game that was won, and the game under way where the
  rules are the same.
- Every new screen on every glass of the list (`test/hud.test.ts`): nothing on another, nothing off the glass, 44 px,
  4.5 to 1, in both languages and all three palettes.
- "Back" of the device goes one step out on every screen and leaves the game from the pause and from the title: at most
  three times from any state ([ADR-0018](../../../decisions/0018-a-game-may-hold-the-whole-screen.md)).
- Script before the first picture at most 217 kB; draws at most 60 on the title and the islands.
- By touch, mouse and keys in Chromium and WebKit; conformance and end-to-end tests pass.

## Report

Built 2026-12-31. **Still to come: the owner on a phone:** is the lesson of the first level enough, or too much; is the
way from island to island clear; does the "back" of the phone do what one expects?

| | Before | Now | Limit |
| --- | --- | --- | --- |
| Script before the first picture | 213 kB | 216.7 kB | 217 kB |
| Loaded after it, all new screens in one file | – | 16 kB | – |
| Draw calls, title | – | at most 45 | 60 |
| Draw calls, islands | – | 9 | 60 |
| "Back" from any state until the player is out | – | at most 3 | 3 |

- **Nothing of a player's is lost:** a save of version 2 goes on; 1,370 spoiled saves were read by the second reader,
  none throws and none loses lamps of its own accord. What a newer version of the game adds stays in the save.
- **Going from level to level gives everything back:** 50 openings leave as many objects on the graphics card,
  listeners and page elements as before.
- **What the review found** (a second reader): thirteen points, eleven mended; one is of looks and left, one is the
  script's size, which is within its limit. The worst: a double tap on "who comes" called the wave with no tower built,
  for the button that calls it moved under the finger. Any button now lets the second half of a double tap go if it is
  not its own.
- **A line that said more than a player needs was cut:** where a game was dropped, the title says only that; that a new
  one begins is seen.
- **Left, small** `[A]`: in English at 667 × 320 the line about the last wave has no room on the small plate; upright an
  island's name may touch its neighbour; on 320 × 568 with a notch and four kinds of enemy the full plate names what
  stops them and leaves out what they are good at.
- **Not tried:** a real screen reader, the sound on a phone, the graphics of a real phone.

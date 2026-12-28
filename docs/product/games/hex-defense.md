---
id: GAME-hex-defense
title: Thủ Thành / Hex Defense
status: draft
date: 2026-12-28
sources:
  - docs/research/2026-12-28-tower-defense.md
  - docs/plans/p3-mvp/packets/td-slice.md
---

# Thủ Thành / Hex Defense

- **Game id:** `hex-defense`
- **Ages:** not set
- **Themes:** both

## Pitch

A small land of hexagons seen from above. Enemies walk one road to the keep; build towers beside it and hold for ten waves.
A neutral theme, without Tò He's brand (owner, 2026-12-28: "giữ trung lập, kệ tohe brand đi").

## Rules

- **The map** is hexagons, from the first version on (owner, 2026-12-28: "định rõ từ đầu luôn là 1 ô ta sẽ làm hình lục
  giác"). The road is fixed. Towers go on grass; the road, trees and rocks take none.
- **A wave starts when the player says so.** Nothing counts down. Towers can be built, raised and sold at any time.
- **Towers**, three levels each: **Cung** (fast, one enemy), **Pháo** (slow, a group), **Băng** (slows a group). Selling gives
  back 70% of what was spent.
- **Enemies:** the walker, the runner (fast, weak), the brute (slow, strong, costs 3 lives), the shell (armour takes 8 off
  each hit, so small hits do little).
- 20 lives. A game is won after wave ten, lost at 0 lives.
- Every number is in `games/hex-defense/content/units.ts`.

## How it is built

| Part | What | Rule |
| --- | --- | --- |
| `rules/` | The game as a pure machine of 20 steps a second: a state, commands, events | Whole numbers only; no DOM, no Three.js, no clock |
| `content/` | Maps as text, and the numbers of towers, enemies and waves | A new number is a line here; a new tower also needs its shape in `view.ts` and its words, a second map a way to choose it |
| `client/view.ts` | The picture, on Three.js | Reads the state, never changes it |
| `client/game.ts` | Taps into commands, the clock, the save | |

- **Distance on hexagons is exact:** in axial coordinates the squared distance is q² + qr + r², so no square root enters the
  rules and every engine computes the same game.
- **Ready for co-op, not built:** each command and tower names its player, and each player has their own gold.
- **Drawn only when something changes:** between waves nothing moves, so nothing is drawn and the phone rests.
- **Drawn in code:** no model or picture from others.

## Modes

One map, alone, offline. The game is kept at every command, at the end of a wave and every 3 seconds of one. It goes on
exactly from what was kept, so leaving in the middle of a wave costs at most those 3 seconds of play.

## Budgets

Measured on 2026-12-28.

- **Size:** 647 kB of JavaScript (170 kB gzipped), most of it Three.js; 67 kB of fonts.
- **Save:** about 5 kB in the fullest moment of the bots' games, 7.4 kB with a tower on every cell, of 64 KiB.
- **Length:** a won game is 5 to 6 minutes at normal speed, building aside, as bots play it (owner: "5-20p đều hợp lý"); a person takes
  longer to choose. At 3× it is shorter.
- **Script time of a picture:** 19 ms at the 95th percentile with 20 enemies and the CPU slowed 6 times. The graphics chip was
  **not measured**: this machine draws in software.
- **Weak phone:** not measured yet.

## Requirements

REQ-GAMES-018, REQ-GAMES-017, REQ-GAMES-012.

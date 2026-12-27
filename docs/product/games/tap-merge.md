---
id: GAME-tap-merge
title: Chạm Ghép / Tap Merge
status: draft
date: 2026-12-28
sources:
  - docs/plans/p3-mvp/packets/tap-merge.md
  - docs/research/2026-12-19-v1-port.md
  - docs/architecture/contracts/game-contract.md
---

# Chạm Ghép / Tap Merge

- **Game id:** `tap-merge`
- **Ages:** 6+ `[A]`
- **Themes:** both

The port of v1's Chạm Ghép 0.9.1 (`games/tap-merge/SPEC.md` in `vinh466/tohe-play`, archived). The owner approved its
rules in chat, 2026-10-14 to 2026-11-08; the rules, their constants and the feel are v1's. This page says what the
game does here. Hành Trình, Mỗi Ngày and Sổ Tay Khối follow with
[tap-merge-modes](../../plans/p3-mvp/packets/tap-merge-modes.md).

## Pitch

A board always full of numbers. Tap a block: every equal block connected to it, diagonals too, merges into it. One tap
is the whole move; there is no timer, and nothing merges on its own. A game to open and play without thinking.

## Rules

The rules are `games/tap-merge/rules`: pure, seeded, no clock.

- **Board:** 5 columns × 7 rows, always full of powers of two, written `2048`, `4K`, `1M`: never more than 4 characters.
- **A move:** the tapped block takes in its whole group, the equal blocks connected to it in 8 directions. It becomes
  the group's sum **rounded up to a power of two**: 2 blocks double it, 3 or 4 make it ×4, 5 to 8 make it ×8, 9 to 16
  ×16. The blocks above fall, and new ones fill the top. A block with no equal neighbour refuses the tap. There are no
  chains: every merge is a choice.
- **Score:** the new value × the number of blocks taken in.
- **The rising floor:** 4K, 16K, 64K, 256K, … are milestones. Making one retires the smallest value: its blocks leave the
  board, each scoring the largest block's value, and it never comes again.
- **New blocks** come from the state's generator: exponents from the floor up, 3 to 6 different values, small ones more
  often.
- **Xáo trộn:** a game starts with one shuffle and earns one for each new largest block, 3 at most. It works only when no
  block can merge, so nobody spends it by accident, and always leaves a move.
- **The end:** no block can merge and no shuffle is left. Every game ends; v1 simulated a median of about 2,800 taps for a
  player who taps anything that merges, and about 11 million points.

## Modes

One in this version: **Vô Tận**, endless, solo, offline. No ranked play and no boards (NEXT, ADR-0002).

## Screens

- **The board first.** The game opens on its board, with no title screen `[A]`: a game under way goes on, else a new one
  starts. The hub's bar is the way back.
- **The first moves teach.** A new player sees a hand on the biggest group and one line, then a second line after the
  first move. After two moves the goal takes their place, for good.
- **The HUD:** the score, **Xáo trộn** with how many are left ("Chạm để xáo!" when no block can merge), and the best. A
  score that would not fit is shortened, `12,34M`, never rounded up.
- **The goal line:** "Mục tiêu [4K] tạm biệt [2]", lit when one more new largest block reaches it; and **Tuỳ chọn**:
  Chơi tiếp, Màu khối, Cách chơi, Ván mới, which asks first when a move was made.
- **The end card:** the score, the best, the largest block, **Chơi ván nữa**.
- **Without a touch screen:** the arrow keys choose a block and Enter merges it. What the board announces is also said to
  screen readers; the board itself is a canvas they cannot read.

## Feel

Feedback grows with how rare a moment is. Shakes and particles are skipped for players who prefer reduced motion; sound
and vibration follow the hub's sound switch.

| Moment | What happens |
| --- | --- |
| A finger on a group | The blocks lift, with a ring, and a light tick; a block alone sinks |
| A merge | The group is pulled in like a ripple, the block swells, "+points", a note that climbs with the value |
| 6 or more taken in | "Gom 7!" and a combo sound; from 9, brighter, with a small shake |
| A new largest block | From 64 on, or when it earns a shuffle: "Khối mới: 128!", "+1 lượt xáo"; from 512 a small shake |
| A milestone | "Tạm biệt khối 2!" with its points; the retired blocks pop one after another; a medium shake |
| The best is passed | "Vượt kỷ lục!", a fanfare, confetti; once a game |
| The end | The board dims; confetti when it is a record |

## Block colours

The player's choice, kept in the save, the same in light and dark: **Hoàng hôn** (the default, gradual), **Tương phản
mạnh**, **Kẹo pastel**, **Neon**, and **Dễ phân biệt**, built on the Okabe–Ito palette for red–green colour blindness.
From 64K the colours come round again with a gold ring. Every number keeps 4.5:1 on its block, and in every preset but
the first, two numbers in a row are clearly different colours (`games/tap-merge/test/palette.test.ts`).

## Save

One save: the colours, whether the hints are over, the best, and the game under way with its generator's state, so it
continues exactly. It has its own version; v1's saves are not read (owner, 2026-12-19: "bỏ luôn, là phát triển từ
đầu"). It is kept at the start and after every move, before the move is shown. A broken part never costs another: a
damaged game still leaves the best score.

## Budgets

Measured on the owner's machine, 2026-12-28, for 0.10.0:

- **Size:** 80.8 kB of JavaScript (29.4 kB gzipped), 9.2 kB of CSS and 67 kB of fonts. `hello` is 14.2 kB gzipped, most of
  it the SDK.
- **Save:** 328 bytes in the middle of a game, 405 at the largest numbers it can hold; the budget is 64 KiB.
- **Frames**, 412 × 867 at a pixel ratio of 2.625, a tap every 0.7 s: 16.7 ms at the median and the 95th percentile. The
  game's own code takes 1.2 ms of a frame.
- **Weak phone:** not measured yet. With the CPU slowed 6 times, moving blocks run at about 20 frames a second here, but
  most of that is this headless browser painting the canvas without a GPU, which a phone has. A real phone decides `[A]`.

## Requirements

[REQ-GAMES-002, REQ-GAMES-011, REQ-GAMES-012](../requirements/games.md).

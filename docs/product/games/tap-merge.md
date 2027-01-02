---
id: GAME-tap-merge
title: Tap Merge
status: draft
date: 2026-12-28
sources:
  - docs/plans/p3-mvp/packets/tap-merge.md
  - docs/plans/p3-mvp/packets/tap-merge-modes.md
  - docs/research/2026-12-19-v1-port.md
  - docs/architecture/contracts/game-contract.md
---

# Tap Merge

- **Game id:** `tap-merge`
- **Ages:** 6+ `[A]`
- **Themes:** both

The port of v1's Tap Merge (then Chạm Ghép) 0.9.1 (`games/tap-merge/SPEC.md` in `vinh466/tohe-play`, archived). The owner approved its
rules in chat, 2026-10-14 to 2026-11-08; the rules, their constants, the levels and the feel are v1's. This page says
what the game does here.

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
- **Shuffle:** a game starts with one shuffle and earns one for each new largest block, 3 at most. It works only when no
  block can merge, so nobody spends it by accident, and always leaves a move.
- **The end:** no block can merge and no shuffle is left. Every game ends; v1 simulated a median of about 2,800 taps for a
  player who taps anything that merges, and about 11 million points.

## Modes

Three, all solo and offline, on the same rules. Each keeps its own game under way: changing mode, closing the game or
opening it on another device loses none of them. No ranked play and no boards (NEXT, ADR-0002).

- **Endless:** endless, for the best score. Where a new player starts.
- **Journey:** 24 short levels in 3 chapters of 8. A level gives a board and a block to make. It ends when the block
  is made: 1 star, 2 or 3 when it took few enough taps. A chapter opens once 6 levels of the one before are done. The
  best stars of a level are kept. A test finishes every level with three stars on these rules.
- **Daily:** one board for each day, the same for everybody, by the player's own date, and 120 taps. The largest block
  gives the stars: 1K, 2K, 4K. A day with a star is stamped in a calendar of four weeks once its 120 taps are spent. Days are counted, never in a row, and a missed one
  takes nothing away (REQ-GAMES-010); the same day can be played again, and its best result stays.

## Block notebook

A notebook of what the player has made, in every mode: 20 cards, one for each block from 2 to 1M, with a name, a line
about it, the day it was first on the board and how many times it was made; and 11 badges, each with how to earn it. Recognition only: no
coins, no timer, nothing expires (vision, principle 3).

## Screens

- **The main menu first** (owner, 2027-01-02: "hub mở game là loading -> mainmenu"). The game holds the whole screen
  (ADR-0018). Its picture and name stand there while it loads; then the buttons come: **Play**, or **Keep playing** when a game is
  under way, with the way of playing beside it; **Way of playing**, **Block notebook**, **Options**, **Invite a friend** (ADR-0024) and **Leave the game**.
- **Back** closes a sheet, then goes from the board to the menu, then to the hub's shelf.
- **The first moves teach.** A new player sees a hand on the biggest group and one line, then a second line after the
  first move. After two moves the goal takes their place, for good.
- **The HUD:** the score, **Shuffle** with how many are left ("Tap to shuffle!" when no block can merge), and the best. A
  score that would not fit is shortened, `12.34M`, never rounded up.
- **The goal line**, lit when one more new largest block reaches the goal. Endless: "Goal [4K] goodbye [2]". A level:
  its block, "Tap 12/20" and the stars still possible. Daily: "Tap 34/120" and the block of the next star.
- **Options over the board:** Keep playing, Way of playing, Block colours, How to play, the sound, New game, which asks first when a
  move was made, and Main menu. **In the menu:** the colours, How to play, the sound and the language (ADR-0023). The levels and the
  calendar open from Way of playing. All are sheets `[A]`.
- **The end card:** the result, new cards and badges, then the next thing to play: **Play again**, **Next level**
  or **Play this level again**; then **Play another way** and **Main menu**.
- **Without a touch screen:** the arrow keys choose a block and Enter merges it. What the board announces is also said to
  screen readers; the board itself is a canvas they cannot read.

## Feel

Feedback grows with how rare a moment is. Shakes and particles are skipped for players who prefer reduced motion; sound
and vibration follow the hub's sound switch.

| Moment | What happens |
| --- | --- |
| A finger on a group | The blocks lift, with a ring, and a light tick; a block alone sinks |
| A merge | The group is pulled in like a ripple, the block swells, "+points", a note that climbs with the value |
| 6 or more taken in | "7 at once!" and a combo sound; from 9, brighter, with a small shake |
| A new largest block | From 64 on, or when it earns a shuffle: "New block: 128!", "+1 shuffle"; from 512 a small shake |
| A milestone | "Goodbye 2!" with its points; the retired blocks pop one after another; a medium shake |
| The best is passed | "New best!", a fanfare, confetti; once a game |
| The end | The board dims; confetti when it is a record |

## Block colours

The player's choice, kept in the save, the same in light and dark: **Sunset** (the default, gradual), **High
contrast**, **Pastel candy**, **Neon**, and **Easy to tell apart**, built on the Okabe–Ito palette for red–green colour blindness.
From 64K the colours come round again with a gold ring. Every number keeps 4.5:1 on its block, and in every preset but
the first, two numbers in a row are clearly different colours (`games/tap-merge/test/palette.test.ts`).

## Save

One save: the colours, whether the hints are over, the best, the game under way in each mode with its generator's state,
so it continues exactly, the stars, the stamped days (the last 400), the cards and the badges. It has its own version; v1's saves are not read (owner, 2026-12-19: "bỏ luôn, là phát triển từ
đầu"). It is kept at the start and after every move, before the move is shown. A broken part never costs another: a
damaged game still leaves the best score.

## Budgets

Measured on the owner's machine, 2026-12-28, for 0.11.0 unless it says otherwise (0.12.0 changed only its pictures and where its colours are written):

- **Size:** 108.3 kB of JavaScript (39.1 kB gzipped), 11.8 kB of CSS and 67 kB of fonts. `hello` is 14.2 kB gzipped, most
  of it the SDK.
- **Save:** 7 211 bytes at the largest: three games under way, every star, card and badge, 400 days. The budget is
  64 KiB.
- **Frames** (0.10.0), 412 × 867 at a pixel ratio of 2.625, a tap every 0.7 s: 16.7 ms at the median and the 95th percentile. The
  game's own code takes 1.2 ms of a frame.
- **Weak phone:** not measured yet. With the CPU slowed 6 times, moving blocks run at about 20 frames a second here, but
  most of that is this headless browser painting the canvas without a GPU, which a phone has. A real phone decides `[A]`.

## Requirements

[REQ-GAMES-002, REQ-GAMES-010, REQ-GAMES-011, REQ-GAMES-012](../requirements/games.md).

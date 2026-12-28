---
id: RES-2026-12-28-architecture-review
title: Does the architecture hold for twenty games and more
status: closed
date: 2026-12-28
sources:
  - docs/plans/p3-mvp/plan.md
  - docs/architecture/overview.md
  - docs/research/2026-12-28-ux-20-games.md
  - docs/research/2026-12-28-client-stacks.md
---

# Does the architecture hold for twenty games and more

- **Depth:** R3, from the port of Chạm Ghép and measurements on the local stack.
- **Asked for:** M8 of the [P3 plan](../plans/p3-mvp/plan.md#m8--platform-review), `review-architecture`. The decisions are
  the owner's (`platform-decisions`).

**In one line:** the seams are right and stay; what does not hold is the work repeated for each game, and a shelf made for
a handful.

## Facts

### What one more game costs today

| | Measured, 2026-12-28 | At 20 games |
| --- | --- | --- |
| Lists that name the game by hand | 6: `.env.example`, two chart value files, the E2E harness, the conformance script's tap list, the lab's screens; and the live values, elsewhere | 120 entries to keep in step |
| Code copied from another game | the 42-line Vite file; the fonts, 67 kB a game | 840 lines; 1.3 MB on a device, since each origin has its own cache |
| Written again in the game, though not about it | about 700 lines: sheets, stars, a level grid, a calendar, end cards | each a little different |
| Build | 2.7 s | cached by turbo when unchanged |
| Types and tests | 8.8 s for Chạm Ghép | cached when unchanged |
| Conformance | about 30 s a game, 4 workers | about 10 minutes for every pull request, whatever it touched |
| Covers on a computer's shelf | one origin for each game | 19 origins asked at once; 49 at 50 games |

### What held

- Two games, and four throwaway ones on other stacks, went through the contract unchanged.
- The hub, the API and the saves needed no change for Chạm Ghép. Its largest save is 7 kB of 64.
- A list of saves comes without their data, so 50 games do not slow a sign-in.
- The local loop: an agent built, looked at and tested the whole port here.

## Options

Cost: **S** one small packet, **M** one full packet, **L** several.

### Keep

| What | Why |
| --- | --- |
| One contract, one origin per game (ADR-0008, ADR-0010) | It is what lets a game be on any stack and break alone. |
| Rules as pure code on a shared generator | v1's rules moved in one piece and were proven by replay. |
| Save sync, one save per game | No change needed; the shelf can already read when each was played. |
| No engine in the platform (Q-026) | An engine is a game's choice; the contract does not mind. |
| One repository, one release | Each game's build is cached; nothing yet asks to split it. |

### Change

In the order they pay back.

| # | Change | Tier | Cost | Why |
| --- | --- | --- | --- | --- |
| 1 | **One list of games.** `games/*/game.json` is the source; the lists above are generated or read from it. | T2 | S | Six places to forget. |
| 2 | **A game preset**: one Vite preset with the manifest, the worker, no inlined files, and a `pnpm new-game` that starts from it. | T2 | S | Each game copies 42 lines and can fall into the `.wasm` trap. |
| 3 | **`game-ui` gains the frame of a game**: sheet, end card, stars, level grid, calendar, banner queue, floating words. Taken out of Chạm Ghép, not designed anew. | T2 | M | About 700 lines a game. |
| 4 | **The shelf**, flow A of the [UX note](2026-12-28-ux-20-games.md), with a square picture and a kind in the manifest. | T3 for the manifest | M | 10.6 screens at 20 games. |
| 5 | **The SDK keeps `pause` and `settings`** until the game listens; the games host compresses. | T2 | S | An engine misses them; Phaser opens a second sooner. |
| 6 | **Conformance of what changed** on a pull request, of every game on `main`. | T2 | S | 10 minutes for each pull request at 20 games. |
| 7 | **Contract additions, together:** `loading` and `playable`; a game's line and entries for the shelf; an init that opens one; what a game adds to the shared menu. | T3 | L | Flow B, engines, and one way out of every game. |
| 8 | **Pictures from the hub**: covers and icons copied into the hub's build. | T2 | S | One connection in place of one per game; the shelf then has its pictures offline too. |

### Drop

Nothing large. Chạm Ghép's own sheets go when 3 is built.

### Watch, and leave

Fonts copied by each game (67 kB, cached after the first opening); one release for all games; the heavy engines.

## Recommendation

Build 1, 2, 5 and 6 first: small, T2, and they make every later game cheaper. Then 3 and 4 together, since the shelf and the
frame of a game are one flow. Then 7 as one ADR and one packet, with a second game at hand that needs it. 8 with 4.

**The owner decides:**

1. The aim: the vision says "a handful of small games"; 20 and more needs an ADR.
2. The flow: A, B or C.
3. The contract additions of 7, and when.
4. Whether heavy games (over 5 s to open) are welcome at all.
5. Which game comes next. It should be unlike Chạm Ghép, so that 3 and 7 are not made for one game.

## Conclusion

Closed 2026-12-28. The owner accepted the proposals: "đè xuất ổn nha". Changes 1 to 6 and 8 become packets of M8; of change
7, only what co-op and flow B need, each when its game comes. The next game is a tower defense.
[ADR-0014](../decisions/0014-a-frame-for-many-games.md).

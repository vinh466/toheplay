---
id: GAME-hello
title: Xin chào / Hello
status: draft
date: 2026-12-07
sources:
  - docs/plans/m0-walking-skeleton/packets/k4-game-contract.md
  - docs/architecture/contracts/game-contract.md
---

# Xin chào / Hello

- **Game id:** `hello`
- **Ages:** not set: a reference game
- **Themes:** light

**The technical reference game, not a product.** It exists to exercise the
[Game Contract](../../architecture/contracts/game-contract.md) end to end in the walking skeleton (packet K4): the
handshake, `save()`, pause and resume, and a seeded rule. It is the smallest game a new game can start from. Whether
players ever see it is not decided here.

## Pitch

One big button. Tap it until the counter reaches the target.

## Rules

- At the start, a target from 10 to 30 taps is drawn from the session's seed (`games/hello/rules`).
- Each tap adds one to the counter. Reaching the target shows a short message; tapping on is allowed.
- The state is the target and the count. It is saved after every tap and restored from `init`, so a restored game
  keeps its own target.
- On `pause` the button is disabled until `resume`.
- From 0.3.0 it uses the game kit (`@toheplay/game-ui`): a pop and a short buzz on each tap, a fanfare and a longer
  buzz on the tap that reaches the target; silent and still when the hub's sound is off.
- **A second build holds the whole screen** (`games/hello/variants/whole/`, from 0.4.0; ADR-0018): the same game with a
  menu to leave from, a sound switch, room for the notch, and an answer to "back", which opens the menu and, with the
  menu open, leaves. Tests use it, and a new game that wants the whole screen can start from its `screen.ts`.

## Modes

One: solo, offline. No scores, no rooms.

## Budgets

- **Save:** the state is under 30 bytes of JSON, far inside the default save budget of 64 KiB.
- **Size:** 44.8 kB of JavaScript (14.6 kB gzipped) for 0.4.0, measured locally on 2026-12-30; almost all of it is
  the SDK and `zod/mini`, and the kit's sound, haptics and theme add 2.8 kB (1.1 kB gzipped). No budget is set yet `[A]`.
- **Weak phone:** not measured yet.

## Requirements

None yet: P1 has not written requirements for games.

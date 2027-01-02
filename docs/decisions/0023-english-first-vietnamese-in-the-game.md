---
id: ADR-0023
title: English is the first language, and Vietnamese is switched on inside a game
status: accepted
date: 2027-01-02
deciders: owner
supersedes: none
sources:
  - docs/product/vision.md
  - docs/architecture/contracts/game-contract.md
---

# ADR-0023: English is the first language, and Vietnamese is switched on inside a game

## Context

- The vision had Vietnamese as the face and English as the support (v1 PRD §3), and the hub spoke Vietnamese only.
- The owner, 2027-01-02: "toàn bộ ứng dụng chuyển sang tiếng anh chính đi (giờ pham vi user kiểm soát r, k cần phục vụ
  cộng đồng), game cũng vậy, và tiêng việt là optinal (user tự switch ingame)".
- Every game already has all its words in both languages and takes one from `init.locale`. No game can change it.

## Options

1. **Each game keeps the choice in its save.** No new message; every game builds it again, and the choice is made anew
   in each.
2. **The game says it, the hub keeps it,** as with the sound (ADR-0018), and opens the game again in that language.
3. **A switch in the hub.** The owner asked for it in the game.

## Decision

Option 2 `[A]`, inside protocol 1.

1. **The hub and the site speak English only.**
2. **`init.locale` is `en`** until the player chooses otherwise.
3. **Game → hub `language`** with `locale`. The hub keeps it on the device, for every game, ends the session once its saves
   are stored, and opens the game again with the new `locale`. So no game has to change its words while it runs. It is no
   restart in the sense of save sync's rule 10: it is not counted and no notice is shown.
4. **A game offers the switch where its settings are,** named in the language it leads to. The shell of `game-ui` has it.
5. **Both languages stay required in a game.** English comes first when something is written or judged.

## Consequences

- An older hub ignores `language`: the switch then does nothing.
- The language stays on one device; it does not travel with the profile.
- A game's name as a picture (`logo`) is drawn in English.

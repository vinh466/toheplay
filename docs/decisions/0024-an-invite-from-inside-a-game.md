---
id: ADR-0024
title: A game asks for an invite, and the hub shows it
status: accepted
date: 2027-01-02
deciders: owner
supersedes: none
sources:
  - docs/architecture/contracts/game-contract.md
  - docs/architecture/identity.md
---

# ADR-0024: A game asks for an invite, and the hub shows it

## Context

- A friend comes in by a link that a player makes in the hub (ADR-0022). The owner, 2027-01-02: "có thể chỉ có thể tạo tài
  khoản khi có lời mời từ game hay từ hub", and then "làm tiếp mời bạn từ trong game".
- A game that holds the whole screen has nothing of the hub around it, and never calls the platform API (Game Contract §11).

## Options

1. **The hub gives the link to the game,** which shows it in its own look. The game then holds a code that lets someone in, and
   every game builds copying, sending and the errors again.
2. **The game asks, the hub shows its own sheet over it.** One message without fields; the look changes for a moment.

## Decision

Option 2 `[A]`, inside protocol 1.

1. **Game → hub `invite`,** without fields. Any game may send it after `ready`.
2. **The hub pauses the game and lays a sheet over it** with a link to that game, by the same rules as `/play/invite`: one new
   person from a player the owner allows, friends with an account from everyone else. A link is made only when the player presses
   **Make a link**, so a game cannot use up invites.
3. **Closing the sheet, or "back", resumes the game** where it was. A restart waits until then.
4. **A game offers it in its main menu,** and may offer it in its pause. The shell of `game-ui` has it.

## Consequences

- The game never sees the code or the link.
- The sheet is in English, as all of the hub (ADR-0023), also over a game in Vietnamese.
- An older hub ignores `invite`: the button then does nothing.

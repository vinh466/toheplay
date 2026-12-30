---
id: ADR-0018
title: A game may hold the whole screen, and "back" always finds a way out
status: accepted
date: 2026-12-30
deciders: owner
supersedes: none
sources:
  - docs/research/2026-12-30-a-hud-before-code.md
  - docs/research/2026-12-30-a-hud-of-its-own.md
  - docs/architecture/contracts/game-contract.md
  - docs/decisions/0013-theme-settings-orientation.md
  - docs/decisions/0014-a-frame-for-many-games.md
---

# ADR-0018: A game may hold the whole screen, and "back" always finds a way out

## Context

- The owner, 2026-12-30: "sau khi vào game từ hub thì toàn bộ flow sẽ do game kiểm soát" (after one enters from the hub
  the whole flow is controlled by the game), and accepted option 1 of
  [Q-060](../questions.md#q-060-who-holds-the-screen-while-a-game-is-played): the game holds all of the screen if its
  manifest asks for it.
- Protocol 1 has no words for it: a game cannot ask for the screen, say that the player leaves, or switch the sound.
- [Tried](../research/2026-12-30-a-hud-before-code.md#2-a-game-that-hangs): a game that hangs stops the hub's page too,
  so the bar is no way out of a hang today. It is one out of a game that lives but is broken.
- ADR-0014: the platform gives the way in and the way out; a game owns the rest.

## Options

1. **The game asks, the hub steps aside, "back" goes through the hub.** The hub hears the phone's back, asks the game,
   and shows its bar when no answer comes.
2. **The same, and the game handles "back" alone** with `CloseWatcher`. Less to build; a broken game then holds the
   player, and older browsers do not have it.
3. **A small button of the hub stays in a corner.** Always a way out; refused with Q-060, for it stays a foreign thing
   in the picture.

## Decision

Option 1, inside protocol 1. The owner accepted it as proposed on 2026-12-30: "ok duyệt hết theo đề xuất, merge
#56 rồi #58 đi" (all approved as proposed; merge #56, then #58).

1. **The manifest gains `screen`**, optional: `bar` (the default) or `whole`. A game without it changes in nothing.
2. **With `whole` the hub's bar goes when the game says `ready`,** and the frame fills the screen, under the notch too.
   In everything the hub itself says (opening, failed, stopped, open elsewhere, turn the phone) its bar is there.
3. **Game → hub `leave`,** without fields: the player leaves. The hub ends the session when the last save is stored, as
   it does now when one leaves by the bar, and shows the shelf. Any game may send it.
4. **Game → hub `sound`** with `muted`: the player switched it inside the game. The hub keeps it and answers with
   `settings`, which is what the game follows, as for the hub's own switch.
5. **Hub → game `back`** with a `requestId`, and **game → hub `backed`** with it and `stay`. When the player goes back,
   the hub asks. `stay: true`: the game closed something or shows its pause. `stay: false`: the hub goes to the shelf.
   No answer within a second: the hub shows its bar over the game, and the next "back" leaves. The SDK answers `false`
   for a game that does not listen, so such a game leaves at once, as today. The hub asks only a game with `whole`.
6. **`init` and `settings` gain `insets`,** optional: how many points the notch and the home bar take on each side of
   the frame. The hub sends them to a game with `whole`, and again when the phone is turned. Without them the SDK gives
   zero.
7. **The conformance kit** checks for a game with `whole`: it starts without `insets`; it answers `back` within a
   second, running and paused; after at most three times "back" it lets go or leaves.

## Consequences

- **Easier:** a game is one thing from the way in to the way out. Later games get it by one line.
- **Harder:** such a game must itself offer leaving, sound and pause, and be right about its insets. The hub gains a
  case.
- **Older games and hubs go on:** an older hub ignores `leave` and `sound`, but still has its bar, so nobody is held; it
  refuses only a manifest it cannot read, and the manifest is built into the hub with the game.
- **Not solved, as today:** a real hang. On computers `Origin-Agent-Cluster` would free the hub; it may come with any
  later change of the headers.
- **To be tried before this is accepted as built:** "back" on the owner's phone, and on an iPhone with the app
  installed. Where a phone does not let the hub keep its spare entry, "back" leaves at once, as today, and nothing is
  lost, for the game is saved.

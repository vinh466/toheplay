---
id: ADR-0019
title: A game may name files that are fetched only when they are wanted
status: accepted
date: 2026-12-31
deciders: owner
supersedes: none
sources:
  - docs/architecture/contracts/game-contract.md
  - docs/research/2026-12-07-offline-game-files.md
  - docs/product/games/hex-defense.md
---

# ADR-0019: A game may name files that are fetched only when they are wanted

## Context

- The owner, 2026-12-13: a game opened once must play offline ("Bắt buộc", mandatory). So the worker the SDK writes
  stores every file of a game's build at the first visit ([contract §11](../architecture/contracts/game-contract.md)).
- Thủ Thành's music is 1.07 MB in three loops and is off until a player turns it on (owner, 2026-12-30). The game does
  not ask for it while it is off, but the worker does: everybody pays for it.
- On the board of 2026-12-31 the master proposed to let a game fetch its music only when it is switched on, for a small
  change of the contract. The owner, after playing: "tôi choi thu r, trai nghiem tot, bat tay theo huong đó đi" (I have
  played it, the experience is good, set to work in that direction).

## Options

1. **The manifest names such files.** The step that writes the worker, the conformance kit and a game's own worker all
   read the same line.
2. **An argument of the build step** `tohe-game-sw`. Nothing new in the manifest; but the kit cannot know of it, and a
   game with a worker of its own has no way to say it.
3. **All stays as it is.** Simple, and 1.07 MB for each player who never hears it; later games with more sound or films
   pay more.

## Decision

Option 1, inside protocol 1. That the contract gives way is the owner's word; how, is the master's proposal `[A]`.

1. **The manifest gains `onDemand`,** optional: a list of files of the build, relative to the game's folder; `*` stands
   for any part of one name, not for a folder. Without it nothing changes.
2. **The worker does not fetch them at install.** When the game asks for one, the worker answers from its cache, or
   fetches it and keeps it: from then on it is there offline too.
3. **The game must live without them:** it starts, plays and saves when none of them can be had, online or offline. What
   it cannot show or play then, it leaves out.
4. **The entry, scripts and styles cannot be named.** A name that fits no file of the build fails the build step, so a
   renamed file is noticed.
5. **The conformance kit** checks for a game with `onDemand`: none of these files is asked for before `ready`, and it
   starts and saves while they are blocked.

## Consequences

- **Easier:** sound, films and large pictures that only some want cost nobody else anything.
- **Harder:** a player who turns the music on while offline hears none until there is a network, and only the loops
  heard once are kept.
- **Older games and hubs go on:** the field is optional; the hub does nothing with it.
- **Not decided:** telling the player how much a switch will fetch.

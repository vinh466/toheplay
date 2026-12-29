---
id: ADR-0016
title: Levels are packs, and a game brings its own Studio
status: accepted
date: 2026-12-29
deciders: owner
supersedes: ADR-0002 in part (the Studio as an app and host of its own, `apps/studio`), for the content of games
sources:
  - docs/research/2026-12-29-numbers-settings-and-growth.md
  - docs/decisions/0014-a-frame-for-many-games.md
---

# ADR-0016: Levels are packs, and a game brings its own Studio

## Context

- The owner, 2026-12-29: "kiến trúc để mở rộng tốt nha, có thẻ có cả studio, tập trung server" (an architecture that
  grows well, perhaps with a studio, centred on the server).
- Thủ Thành wants sixteen levels, three lands for friends and more to come. Today a new level is new code and a new
  version of the game.
- ADR-0002 planned `apps/studio` with a host and a sign-in of its own. ADR-0014 came later: a game owns its stack, and
  the platform never reads its source. A Studio that draws a game's land with that game's renderer cannot be the
  platform's app without breaking this.
- [Tried](../research/2026-12-29-numbers-settings-and-growth.md#4-a-studio): a level fits in 1.4 to 6 kB packed; written
  and read again it gives the same game; machines play 30 games of it in 1 to 2 s.

## Options

1. **Levels stay in the game's code:** nothing to build. Every change is a release, and only a developer can make one.
2. **Packs, and a Studio that is a second page of the game:** the same renderer, rules and bots, so what the maker sees
   is what is played. The platform only keeps and hands out packs it cannot read.
3. **Packs, and one Studio of the platform for all games:** one place for makers. But the platform would have to know
   each game's insides, or offer forms so general that they help nobody.

## Decision

Option 2. Accepted by the owner on 2026-12-29, in chat, on the board that carried it: "ổn nha, nói là MVP k phải là
nhanh mà ẩu, và cần nghiên cứu thiết kế triển khai đủ chắc để mở rộng nữa nhé" (fine; an MVP does not mean fast and
careless, and the research, design and building must be solid enough to grow).

1. **A pack is data:** a level, or later a table of numbers. It never carries code. It has a format, a version, and the
   version of the rules it was made for.
2. **Its name is its content** (SHA-256). A pack never changes; a change is a new pack. A list says which pack a game
   offers now, and going back is pointing at the older one.
3. **One format, two sources:** the packs built into the game, so it plays without a network from the first opening; and
   later those the server offers. The game reads both the same way.
4. **A new pack counts from the next game.** A save and a room hold the name of the pack they began with, and end with
   it.
5. **The Studio belongs to its game,** a second page in the same folder. It runs in the same sandbox and has no network;
   the hub reads and publishes for it, through one optional capability of the contract, `packs`.
6. **Checked three times by one code:** in the Studio, on the server before it is kept, on the phone before it is
   played.
7. **Published only when** it passes the checks, machines have played it, and its maker has won it.
8. **In two steps:** first the Studio writes files into the repository on the developer's machine, with no server and no
   sign-in; then the server's module `packs`, for players with the role `maker`, given by the owner's command.

## Consequences

- **Easier:** a new level is a file; it is drawn, tried and balanced in one place; later it reaches phones without a
  release. The next game with levels gets keeping, versions and publishing for nothing.
- **Harder:** the format is a promise. Old packs must be read or refused with a reason, never guessed at.
- **Given up:** deeds, towers with new behaviour and models as packs. They stay code, and come with a version of the
  game.
- **Changes elsewhere:** the [Game Contract](../architecture/contracts/game-contract.md) (a packet of its
  own); the module list of the [overview](../architecture/overview.md);
  [Q-016](../questions.md#q-016-staff-and-studio-identities-totp-enrolment-and-recovery-and-the-setup-token) for the
  role `maker`. An Asset Studio for pictures and sound, as v1 had it, stays later and is not decided here.

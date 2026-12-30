# Packet game-sound: recorded sounds and music

- **Milestone:** M9 of the [P3 plan](../plan.md); REQ-GAMES-009.
- **Tier:** T2. No new dependency, no change of the contract.
- **Worker:** the master builds; a second reader reads the change before the pull request `[A]`.
- **Depends on:** nothing. `td-feel` builds on it.
- **Asked:** the owner, 2026-12-30, in chat: "ok merge #64 rồi làm tiếp game-sound nhé" (merge #64, then go on with
  game-sound).

## Goal

The kit plays what a game brings: its own recorded sounds, and music that goes round. Thủ Thành proves it with music
behind each hour. A game that uses none of it is as it was.

## Read first

[Sound](../../../product/games/hex-defense.md#sound) in Thủ Thành; [why our own
kit](../../../research/2026-12-28-engines-and-growth.md#sound) and not a package.

## Decisions

| # | Point | Proposal `[A]` |
| --- | --- | --- |
| G1 | Where | In `packages/game-ui`, in the same `createSound`: one context, one switch, one first tap. |
| G2 | Recorded sounds | Named by the game, with one or more takes, never the same twice running. Each has a limit, by default three at once; all together twelve, and then the first makes room. |
| G3 | Volume | Effects and music apart. Music at none is not fetched. |
| G4 | MP3, not M4A | The WebKit our tests run cannot decode M4A; all browsers decode MP3. The research had proposed M4A. |
| G5 | No gap in a loop | A browser may put silence before a decoded MP3. The file holds a round and a little of the next, so the jump is right wherever the sound begins. |
| G6 | Standing still | With the game paused or out of sight all sound stands still and goes on where it was. Muted, nothing is fetched and no context is made. |
| G7 | In Thủ Thành now | Music for day, dusk and night, and its setting: off, quiet, medium, loud. Shots, hits and falls come with `td-feel`, where they are seen too. |
| G8 | Whose music | Komiku's, "It's time for adventure", CC0: three pieces of one series, for they are heard after each other. Which one, by measured loudness, pace and how well it goes round. Kept by the owner, 2026-12-30. |
| G9 | On or off | **Off until a player turns it on:** the owner, 2026-12-30, in chat: "giữ như vậy và tắt nhạc nên đi" (keep it as it is, and turn the background music off). |

## Paths you may change

- `packages/game-ui`; `games/hex-defense`: `client/sound/`, where the flow plays, the settings, `assets/credits.json`,
  `tools/`, `test/`.
- `docs/product/games/hex-defense.md`, `docs/architecture/`, this packet, the plan and its log.

Not the contract, the hub, or the rules.

## Done when

- **Muted:** no context, no file. **Paused:** silent, and a tap does not wake it.
- **Ten shots at once** are heard as a few; a file that does not come is silence and is not asked for at every shot.
- **A loop goes round** in Chromium and WebKit: the two places of the jump differ by less than a quarter of the loudness.
- **The music** begins with the hub's sound and a touch, changes with the hour, and follows the setting, in a real page.
- Music takes at most 1.1 of the 1.5 MB, so the sounds to come have room.
- `tap-merge` and `hello` play as before; conformance and `pnpm verify` pass.

## Report

Built 2026-12-30. The owner kept the pieces and had the music off by default. **Still to come: an iPhone.**

| | Now |
| --- | --- |
| Three loops of 44 s | 357 kB each, 1.07 MB in all; a phone holds one at a time, 9 to 10 MB decoded |
| The two places of the jump | 4 to 5% apart, in both browsers |
| Script before the first picture | 217 kB, as before: the game's sound is loaded after it |

- **The pieces themselves are not kept here** (6.5 MB): `assets/credits.json` has each one's page and fingerprint, and
  the tool refuses another.
- **Still open:** the files kept for playing offline are all of a build (Game Contract §11), so each phone fetches the
  1.07 MB of music once, in the background, also where it stays off. Keeping a file only once it was used would be a
  change of the contract (T3), so the owner decides.
- **OpenGameArt, Kenney and itch.io** ask programs not to fetch; Wikimedia Commons allows it, slowly. What is only there
  must be fetched by a person.

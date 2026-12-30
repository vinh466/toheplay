# Packet td-feel: shots, hits and building are felt

- **Milestone:** M9 of the [P3 plan](../plan.md); REQ-GAMES-009.
- **Tier:** T2. No new dependency, no change of the contract or of how a game turns out.
- **Worker:** the master builds; a second reader reads the change before the pull request `[A]`.
- **Depends on:** `td-art`, `game-sound`. `td-numbers` reads the event of a hit.
- **Asked:** the owner, 2026-12-30, in chat: "ok nhưng giữ như vậy và tắt nhạc nên đi, merge #65 rồi làm tiếp td-feel nhé"
  (fine, but keep it as it is and turn the background music off; merge #65, then go on with td-feel).

## Goal

One sees and hears what one's towers do, without the enemies disappearing behind it and without noise. A weak phone pays
little for it.

## Read first

[Picture](../../../product/games/hex-defense.md#picture) and [Sound](../../../product/games/hex-defense.md#sound) of Thủ
Thành; [hits](../../../architecture/hex-defense.md#14-settings-hits-and-tallies).

## Decisions

| # | Point | Proposal `[A]` |
| --- | --- | --- |
| F1 | Events | The rules say who fired, where it landed, and whom it struck, with broken ice and armour that took most of it. The state stays as it was, so saves and known games do too. |
| F2 | A tower | Its shot throws the cannon's arm back and lets any tower dip. Built, it grows out of the ground; raised, it springs. It shoots from its first step however small it looks. |
| F3 | Where a shot lands | A ring of light on the ground, as wide as what it hits, and pieces that fly. No ball of fire: it hid the enemies. |
| F4 | An enemy | Bright for a tenth of a second when struck; crystals about its feet while slowed, which fly off when a cannon breaks them. |
| F5 | Sounds | Mixed from Kenney's recordings (CC0). What happens all the time has three takes and is quiet; outside the glass it is quieter still. All in one file. |
| F6 | Notes | The start and end of a wave, nightfall, winning and losing are a few notes on one bell, in place of the kit's made ones. |
| F7 | A slow device | After a wave with fewer than 40 pictures a second the game takes the simple picture, says so in a line, and the settings turn it back. Between waves, for the change takes a moment. Never against a choice of the player's, and not kept: a save travels to other devices. |
| F8 | Reduced motion | None of F2 to F4 but the ice; all of the sounds. |
| F9 | Under the finger | A soft touch for every button of the HUD, grass that gives way for a chosen block (owner, 2026-12-31: "thêm âm thanh mềm khi tương tác HUD, âm thanh khi chọn tile đất", add a soft sound for touching the HUD, and one for choosing a block of land). A button with a sound of its own, such as building or the call of a wave, has only that. |

## Paths you may change

- `games/hex-defense/`: the events in `rules/`, `client/`, `assets/`, `tools/`, `test/`.
- `packages/game-ui`: a recording may be a part of a file.
- `docs/product/games/hex-defense.md`, `docs/architecture/hex-defense.md`, this packet, the plan and its log.

Not the numbers of `content/`, the state, or the contract.

## Done when

- **The known games** end with the fingerprint they had.
- **Everything ends:** after the last effect nothing is drawn, and the shadow of a tower is that of the grown one.
- **Room:** with every tower firing and hitting at once nothing runs over, and the budgets hold on all lands.
- **Sounds** lie where they are looked for in Chromium and WebKit; in a real page building, the call, a shot and a hit
  are heard, and nothing while the hub has the game stand still.
- **A slow device** gets the simple picture after a wave, is told so and can turn it back; a fast one is left alone.
- Conformance, `pnpm verify` and the game's end-to-end tests pass.

## Report

Built 2026-12-30. The owner has heard the sounds: "ok nghe ổn đó" (they sound fine); the two of F9 came after that.
**Still to come: a real phone.**

| Budget | Target | Now | Before |
| --- | --- | --- | --- |
| Script before the first picture, packed | 220 kB | 219.5 | 217 |
| Sound | 1.5 MB | 1.29: music 1.07, effects 0.22 | 1.07 |
| Draws, sixteen lands and the first, the usual picture | 60 | 27 to 53 | 25 to 50 |
| Triangles with 150 enemies, the picture that draws the shadows again | 350,000 | at most 335,000 | at most 332,000 |
| Script of a picture, CPU 6 times slower, 40 towers firing | 30 ms | 14 to 17, the slowest 31 | 13 to 14, the slowest 23 |

- **There is no room for script left.** Whatever adds to the first picture next must first load something later.
- **21 sounds, 43 takes, 28 seconds in one file,** about 5 MB in memory. One file, for Vite would put each small one into
  the script, where the platform's policy may refuse it.
- **A sound begins 35 ms after it is asked for** at most, in both browsers: that is how an MP3 begins.
- **Mended on the way:** on a very low glass a line of text pushed the sign of danger out of it.
- **What the review found** (a second reader): seven points, all mended. The first plan tried the simple picture in the
  middle of a wave and took it back where it did not help: that stood still for up to 0.65 s, twice, and compared
  different moments. With a mouse, a raised tower was hidden by what it may be next. In a crowd at three times the speed
  the bell of one who gets through was cut off.
- **Left for later:** the bow has no bow that moves, only its tower dips; wind and crickets by night.

---
id: RES-2026-12-28-client-stacks
title: What the platform needs to host games built on different client stacks
status: closed
date: 2026-12-28
sources:
  - docs/plans/p3-mvp/plan.md
  - docs/architecture/contracts/game-contract.md
---

# What the platform needs to host games built on different client stacks

- **Depth:** R3: one throwaway game per kind of stack, on the real build, contract and conformance kit. The games and
  their dependencies are not in this repository.
- **Asked for:** M8 of the [P3 plan](../plans/p3-mvp/plan.md#m8--platform-review), `research-client-stacks`.

## Facts

### The contract holds

Every stack passes the kit's 12 checks in Chromium and the same 12 in WebKit, **with no change to the contract, the CSP or the
kit**: DOM (`hello`), canvas (`tap-merge`), Phaser 4, Three.js on WebGL, WebAssembly (compiled from AssemblyScript), and
the same WebAssembly game with a 12 MB file it must load first, which stands for a Godot or Unity export.

"Playable" is the time from opening to the first tap that is saved: an emulated phone at 9 Mbit/s and 60 ms, CPU four
times slower, the middle of three runs.

| Stack | Files, raw | gzip | Playable | Playable, files compressed |
| --- | --- | --- | --- | --- |
| DOM (`hello`) | 44 kB | 15 kB | 1.0 s | |
| WebAssembly, small | 41 kB | 13 kB | 1.0 s | |
| Canvas (`tap-merge`) | 120 kB | 42 kB | 1.5 s | 1.6 s |
| Three.js | 579 kB | 144 kB | 2.3 s | 1.8 s |
| Phaser 4 | 1 589 kB | 419 kB | 4.3 s | 3.2 s |
| 12 MB engine, stand-in | 12 041 kB | 12 015 kB | 12.3 s | |

### What broke on the way

1. **A small `.wasm` was blocked.** Vite puts files under 4 kB into the script as `data:`, and `connect-src 'self'`
   refuses that. The kit caught it. One line of build settings fixes it, in every game that needs it.
2. **`pause` was lost while an engine loaded.** The game subscribed after its download, so the hub's `pause` had passed.
   The contract warns of this; a real engine will meet it every time. The SDK could keep the state and hand it over.
3. **Pausing Phaser does not stop its input**, so a paused game still saved. The kit caught it.
4. **Nothing is said between `ready` and playable.** The 12 MB game was `ready` at 0.6 s and playable at 12.3 s: the hub
   took its "Đang mở…" away and the player looked at an empty page for more than 11 seconds.
5. **The games host sends files uncompressed**; the hub's own host compresses. A CDN may hide it live `[A]`; the local
   stack does not have one.
6. **There is no budget.** A 12 MB game passes every check.
7. **The kit taps one element.** That is enough for these games, and not for one that starts with a menu.

### What others ask of a game

Checked on the pages themselves, 2026-12-28. Sizes are of the first load.

| Platform | First load | Time | Says when playable |
| --- | --- | --- | --- |
| [YouTube Playables](https://developers.google.com/youtube/gaming/playables/certification/requirements_stability) | under 30 MiB, should be under 15 MiB | should be under 5 s | `firstFrameReady`, then `gameReady` |
| [CrazyGames](https://docs.crazygames.com/requirements/technical/) | 50 MB; 20 MB for the phone home page | | a gameplay-start event |
| [Instant Games](https://developers.facebook.com/documentation/games/build/game-performance) | ideally under 3 MB | 5 s on 3G | `setLoadingProgress`, `startGameAsync` |

Reported engine sizes, from forums and tests, not official: a Godot 4.4 web export 8.7 MB zipped, 4.9 MB
with unused modules off ([one author's test](https://popcar.bearblog.dev/how-to-minify-godots-build-size/)); Unity 6's default
3D template 10.7 MB ([gist](https://gist.github.com/unitycoder/af73b5bb43f3ee320df49a959df6f3b6)). CrazyGames turns Unity games off on iOS by
default, for frequent crashes ([docs](https://docs.crazygames.com/requirements/technical/)).

### Not tested

Real Godot and Unity exports; threads, which need cross-origin isolation; a real phone; sound; memory.

## Options

| Option | Cost | Risk |
| --- | --- | --- |
| **1. Any stack, one contract, three weights** `[A]`: light (playable within 2 s), engine (within 5 s), heavy (over 5 s: must show progress and say its size first). The kit measures it. | `loading` and `playable` in the contract (T3); a budget in the manifest and the kit. | The numbers need a real phone. |
| **2. A list of allowed stacks** | None in code. | Closes the door the owner asked to keep open, and says nothing about weight. |
| **3. One engine for every game** | A dependency and 419 kB for each game. | Chạm Ghép needs none, and runs in a tenth of it. |

## Recommendation

**Option 1**, with high confidence that the contract is the right seam: six stacks went through it unchanged. Before the
next game: a shared build preset (1 above), an SDK that keeps `pause` and `settings` (2), compressed files (5). With the
first engine game: `loading`, `playable` and the budget (4, 6). Heavy engines wait until a game asks for one.

## Conclusion

Closed 2026-12-28. The contract stays as it is, and a heavy game handles its own loading: no `loading` or `playable`
message and no budget that fails a game, against this note's option 1. The build preset, the SDK that keeps `pause`, and
compressed files are to be built. [ADR-0014](../decisions/0014-a-frame-for-many-games.md), decision 3.

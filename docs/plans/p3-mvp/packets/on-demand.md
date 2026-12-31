# Packet on-demand: files a game fetches only when they are wanted

- **Milestone:** M9 of the [P3 plan](../plan.md), stage 4.
- **Tier:** T3, for the Game Contract:
  [ADR-0019](../../../decisions/0019-files-a-game-fetches-when-wanted.md) is accepted (owner, 2026-12-31).
- **Worker:** one builder in its own worktree; a second reader; the master reviews and joins it.
- **Depends on:** nothing. It runs beside `td-bosses`: it touches of the game only `game.json`, its build and the
  sound's files.
- **Asked:** the owner, 2026-12-31, by accepting
  [Q-071](../../../questions.md#q-071-is-the-music-fetched-only-by-those-who-turn-it-on).

## Goal

Who never turns the music of Thủ Thành on never fetches it. Who does hears it, and hears it offline afterwards. Every
other file is kept at the first visit, as before.

## Read first

[ADR-0019](../../../decisions/0019-files-a-game-fetches-when-wanted.md); [the
contract](../../../architecture/contracts/game-contract.md), §3, §10 and §11; `packages/game-sdk/src/build-worker.ts`
and `worker.ts`; the offline check in `packages/game-kit/conformance/game.spec.ts`.

## Decisions

| # | Point | Proposal `[A]` |
| --- | --- | --- |
| O1 | Schema first | `onDemand` in `packages/contract`, its row in the contract's §3 and the examples in one commit; then the build step, the worker, the kit, the game. |
| O2 | Names | As in the ADR. The loops keep their own names in the build, so three names say it; no other file changes its place. |
| O3 | The worker | One more list in its configuration. A file of it that was fetched whole and well is put into the cache; an error is passed on and not kept. The hash that names the cache covers these files too. |
| O4 | A new version | Loops kept for an older build go with its cache and are fetched again when wanted. Carrying them over is left out. |
| O5 | The kit | Two checks for a game with `onDemand`, and a built example that breaks each, as the self-test does for the others. |
| O6 | The player | No new line, no question: the first round of music starts a little later. Offline without it there is silence, as today when a file does not load. |

## Paths you may change

`packages/contract/`, `packages/game-sdk/`, `packages/game-kit/`, their tests; `games/hex-defense/game.json`,
`vite.config.ts`, `package.json` and a test of its build. Nothing in the game's `client/`, `rules/` or `content/`.
Pages under `docs/` are the master's.

## Done when

- **Measured in the built game, in Chromium and WebKit:** with the music off no loop is fetched, at the first visit or
  the second; turned on, the one of the hour is, once; offline afterwards it is answered by the worker.
- **A game without the field** has the same worker as before but for the empty list.
- **A name that fits nothing,** a script, a style or the entry fails the build with a line that says which.
- Conformance passes for all games, and each new check fails for the example made to fail it.

## Report

What a first visit fetches before and after; what stays open.

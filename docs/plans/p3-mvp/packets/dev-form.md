# Packet dev-form: a change is seen in seconds, and an agent plays it

- **Milestone:** M8 of the [P3 plan](../plan.md).
- **Tier:** T3, decided: [ADR-0020](../../../decisions/0020-uat-and-dev-on-this-machine.md). No new dependency, no
  contract change.
- **Worker:** one builder in its own worktree; a second reader; the master reviews and joins it.
- **Depends on:** `http://` on `localhost` (ADR-0020 §5), which the master puts in first. Side by side with
  [`uat-stack`](uat-stack.md).
- **Asked:** the owner, 2027-01-01, in ADR-0020.

## Goal

An agent changes a file, and with one call sees it, at the scene that matters, and plays on. A person has the same page
and sees the change by itself.

## Read first

ADR-0020; [the trial](../../../research/2027-01-01-the-agents-dev-loop.md), all of it;
`apps/play/e2e/{lab,stack,front,support}.ts`; `apps/play/vite.config.ts`; `packages/game-kit/src/{server,headers}.ts`.

## Decisions

| # | Point | Proposal `[A]` |
| --- | --- | --- |
| V1 | One command | `pnpm dev` starts everything for this worktree and prints one link, signed in. It starts the shared PostgreSQL and provider when they are not up. `.dev/dev.json` says where it is; a second `pnpm dev` in the same worktree says so and leaves. |
| V2 | Its own place | A database `tohe_dev_<name>`, a host `<name>.toheplay.localhost`, the first free port from 7700. Data stays. |
| V3 | Built when asked | The hub and each game by Vite in a process that stays, in memory, when a page is asked for and a file is newer. A game without a Vite config: its `build` script, then its `dist`. A changed shared package is built first; a changed API starts again. |
| V4 | As prod serves it | The same headers, CSP and addresses. No service worker: both `sw.js` are answered with one that removes itself and its caches. |
| V5 | A person's page | Loads again by itself when a build is new. An error stands on it, with file, line and code, and lets touches through. |
| V6 | The tool | `pnpm agent <dev or uat> step…`: many steps in one call. `open`, `scene`, `tap` (a name or a place), `key`, `run <seconds>`, `see`, `shot`, `keep`. After a step that acts it says which words on the screen changed. It ends with what went wrong since the last call: build, console, failed requests, CSP. |
| V7 | Time | Loads in real time, held once the game is ready, and between calls. `run` moves it in small steps. |
| V8 | Its browser | Stays between calls, phone-sized, with Mesa's drawing where the machine has it; closes when it was not used for a while. On `uat` it signs in with an account of its own. |
| V9 | Scenes | `games/<id>/scenes/<name>.json`: the save, no more. A scene the game does not take up is an error. Three for Hex Defense to begin with: a fresh island, the middle of a wave, the boss coming. |
| V10 | The quick check | `pnpm check`: types, lint and the quick tests, side by side; what did not change comes from turbo's cache. A slow test file says so in its name or its project; CI runs all. No test is dropped or made weaker. |
| V11 | Small files | Builds, door, backend, player and commands apart, each tested without a browser where it can be. |

## Paths you may change

`apps/play/` (a folder of its own for this, and `e2e/` where parts are shared), `scripts/`, root `package.json`
(scripts), `games/hex-defense/{scenes,test,vitest.config.ts}`. Not `apps/*/src`, `packages/`, `deploy/`. Pages under
`docs/` are the master's.

## Done when

- `pnpm dev` is ready in under 10 s with the shared parts up; two worktrees run at once; stopping it leaves no process.
- A changed word in Hex Defense is in the answer of one `pnpm agent dev` call, at a scene in the middle of a wave, in
  under 10 s on this machine.
- **The proof:** an agent that has read only the guide plays all three games, and finds and mends a fault planted in
  one.
- `pnpm verify`, `pnpm e2e` and CI pass.

## Report

Commands and what each costs, on a quiet machine and a busy one; departures from the table; which tests are slow and
why; what a game that is not built with Vite would need.

## As built (2027-01-01)

How it is used is in the [guide](../../../guides/development.md#the-agents-loop). On this machine: ready after 4 s; one
call with a scene, a tap, five seconds of a wave and a picture 15 s the first time, when the browser starts, and about
3 s after that; `pnpm check` 6 s and the tests of what changed, a minute when nothing is in turbo's cache.

- **V1:** a form runs only if the one at the port in `.dev/dev.json` answers with the pid written there, so a file left
  behind by one that was killed, or a foreign program with its pid, misleads nobody.
- **V2:** each database bears its worktree's folder as a comment. One whose folder is gone goes at the next start of any
  form; two folders of one name get two databases.
- **V6:** every step has an end, so a loop in the page costs one call. Nothing but the page's own origin may ask
  `/__dev/`, except a person who follows a link.
- **V9:** a scene counts as begun only if the hub gave the game that very save. A test asks the game's own reader about
  the scenes in the repository, so rules that change without new scenes are red in `pnpm check`.
- **V10:** nothing is left out for being unchanged; turbo's cache answers for it. So turbo must know every file outside
  a package that its types and tests read: `scripts/check.test.ts` finds one it does not know.
- **`pnpm lab open` is gone,** and with it the front server of the tests that only it used (ADR-0020).
- **The second reader** found seven ways in which it could say something untrue or hang; all are mended.
- **An agent new to the repository** did seven tasks with the guide alone, on a branch with a planted fault: it saw the
  fault within half a minute of play and had mended and proven it a minute and a half later. What held it up is mended
  too: `pnpm check` had been green with that fault, whose test stood in a slow file; a sale could not be confirmed in
  one call, for the game rightly takes no answer within half a second; time could not be held on a busy machine; `run`
  returned while hundreds of pictures still waited to be drawn, and the next step paid for them; and the kept scenes
  turned to the simple picture after a wave.
- **Not tried:** WebKit; a disk that is full; a PostgreSQL that goes away in the middle.

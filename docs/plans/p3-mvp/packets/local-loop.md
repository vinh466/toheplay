# Packet local-loop: An agent runs, sees and tests the whole app by itself

- **Milestone:** M5 of the [P3 plan](../plan.md).
- **Tier:** T2: tools and tests. No new dependency, no contract change, nothing a player sees.
- **Worker:** the master builds; a `reviewer` at effort high reads the change.
- **Depends on:** nothing.
- **Asked:** the owner, 2026-12-27, in chat: "tất cả sẽ chạy stack local toàn bộ để Agent có thể vòng lặp kiểm tra phát
  triển test".

## Goal

An agent changes something, sees it on a phone-sized screen, tests it and trusts the answer, with no person in the
loop and nothing outside this machine. Today it can do each part, but not simply: the dev stack has fixed ports and one
database, a player is made by hand in a terminal, no command shows the screens, and a busy machine fails good tests.

## What is known (2026-12-27, the owner's machine)

- `pnpm stack:up` cannot start while another project holds `127.0.0.1:55432`; one did.
- The E2E harness (`apps/play/e2e/harness.ts`) already runs a whole throwaway stack on free ports: PostgreSQL, the mock
  provider, the migrations, the API, the games. A script on top of it made a player and took ten screens.
- Its Play build is the E2E one, whose shelf also shows the fixture games. A normal build over it shows what players see.
- Three kinds of false failure: Vite's build lock, `ERR_NETWORK_CHANGED`, and too many workers
  ([lessons](../../../lessons.md), 2026-12-27).
- Conformance took 7.6 minutes in CI for one game (run 50498919901). Most of it is the kit's self-test: 4.8 minutes on
  this machine, against 1 minute for `hello`.

## Decisions

| # | Point | Proposal `[A]` |
| --- | --- | --- |
| L1 | One command for a stack | `pnpm lab` starts the harness's stack with a normal Play build and a signed-in player, prints its addresses and stays up until stopped. Every port is free-picked, so it runs beside the dev stack and in several worktrees at once. |
| L2 | One command to see | `pnpm lab shots` saves a picture of every screen, in light and dark, at 412 × 800, 360 × 640 and 1280 × 800, into `.dev/shots/` (git-ignored). The screens are one list in one file; a game adds its own. |
| L3 | One command to act | `pnpm lab` writes the player's browser state to `.dev/lab.json`, so a script opens any page already signed in. |
| L4 | Workers | E2E and conformance read `TOHE_TEST_WORKERS`; without it, 4 on a developer's machine and Playwright's own choice in CI. Retries stay 0: a flaky test is a bug to find. |
| L5 | `ERR_NETWORK_CHANGED` | First find whether it can be avoided (a Chromium flag, or containers that do not change the host's network). Only if it cannot, a lock lets one suite of this repository run at a time. |
| L6 | A busy port | `pnpm stack:up` names the busy port and the container that holds it, and the two lines of `.env` to change. The defaults stay. |
| L7 | The self-test | It runs when `packages/game-kit`, `packages/contract` or `packages/game-sdk` changed, and always in CI; a game's own loop runs `hello`'s or its own checks only. |
| L8 | The loop, written down | A section "The agent's loop" in the [development guide](../../../guides/development.md): change, unit tests, `lab shots` and look at them, the E2E of what changed, then `pnpm verify`, with what each step costs. |

## Paths you may change

`apps/play/e2e`, `packages/game-kit` (its Playwright configuration and command line), `scripts/`, root `package.json`
(scripts only), `.gitignore`, `docs/guides/development.md`, `docs/lessons.md` (its correction of 2026-12-27), this packet,
the plan's log.

## Done when

- From a clean worktree with the dev stack's ports taken, `pnpm install`, `pnpm build` and `pnpm lab shots` give the
  pictures of every screen, with no question asked; two worktrees do it at the same time.
- Stopping `pnpm lab`, by a signal or a kill, leaves no container and no process of its own.
- `pnpm e2e` passes three times in a row while another heavy job runs on the machine.
- `pnpm verify`, `pnpm conformance` and CI pass, and no check is weaker than before.

## Report

The commands and what each costs in time, what became of `ERR_NETWORK_CHANGED`, and what an agent still cannot see or do
locally.

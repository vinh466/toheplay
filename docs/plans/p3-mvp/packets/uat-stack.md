# Packet uat-stack: what is merged, played the way prod would run it

- **Milestone:** M8 of the [P3 plan](../plan.md).
- **Tier:** T3, decided: [ADR-0020](../../../decisions/0020-uat-and-dev-on-this-machine.md).
- **Worker:** one builder in its own worktree; a second reader; the master reviews and joins it.
- **Depends on:** `http://` on `localhost` (ADR-0020 §5), which the master puts in first.
- **Asked:** the owner, 2026-12-31 and 2027-01-01, in ADR-0020.

## Goal

After a merge one command brings `main` onto a stack that stays. The owner opens the address they already know, finds
their account and saves, and plays what is new.

## Read first

ADR-0020; [the first trial](../../../research/2026-12-31-two-forms-to-play-on.md) §2 and §5; [Images and
chart](../../../guides/development.md#images-and-chart); `deploy/compose/`, `deploy/docker/`, `deploy/smoke.ts`,
`scripts/stack.ts`.

## Decisions

| # | Point | Proposal `[A]` |
| --- | --- | --- |
| U1 | One list of games | A script reads `games/*/game.json` and says ids, save budgets and origins. `uat` takes `TOHE_KNOWN_GAMES` and `TOHE_GAME_ORIGINS` from it; the lab and `ci-plan` count games by it too, not by `package.json`. The chart's own lists are held to it by a test that names the missing game. |
| U2 | Commands | `pnpm uat up`, `update`, `down`, `reset`, `invite`, `status`, `logs`. `update` builds and swaps; `up` starts what is there. `reset` asks first, for it removes the owner's saves. |
| U3 | What is built | `origin/main` after a fetch, from `git archive`, so no working tree is touched or needed. Images are named with the commit; the one before stays, for a way back, older ones go. |
| U4 | Its shape | Compose project `toheplay-uat`: the three images locked down as the chart runs them, the migrations as a step before the API, PostgreSQL with a volume, the mock provider, one Caddy. Only Caddy has a port, on `127.0.0.1`. It starts again with Docker. |
| U5 | Its address | `http://uat.toheplay.localhost:7600`, and `http://localhost:7600` leads there. The provider sits behind the same door, so a tunnel needs one port. |
| U6 | Keys | Made at the first `up`, in a file with mode 0600 outside git. |
| U7 | Which build is it | `status` says the commit that runs, and whether `main` is ahead. The first visit after an update still plays the old build of a game (Game Contract §11): `update` says so. |
| U8 | Proof after an update | Health, the hub's page, and each game's page with its headers. Playing it is the agent tool's (`dev-form`). A failed update leaves the old one running. |

## Paths you may change

`deploy/compose/`, `scripts/`, `apps/play/e2e/stack.ts` (how games are counted), root `package.json` (scripts), the
chart's test. Not `apps/*/src`, `packages/` or `games/`. Pages under `docs/` are the master's.

## Done when

- From nothing, `pnpm uat update` ends with an address where a new player comes in by an invite, plays all three games
  and saves; after `down` and `up`, and after a second `update`, account and saves are there.
- A build that fails, a migration that fails and a port that is taken each say what to do, and leave what ran before.
- It runs beside the dev stack, the lab and another project's PostgreSQL. `pnpm verify` and CI pass.

## Report

Commands and what each costs; sizes and memory; departures from the table; what the way to the phone will need.

## As built (2027-01-01)

How it is used is in the [guide](../../../guides/development.md#uat). Tried under a project of its own: from nothing, a
player by an invite, all three games in Chromium at a phone's size, a save seen in PostgreSQL and found again after a
second `update` and after `down` and `up`; a build, a migration and an API that fail; a taken port.

- **U1, U5:** a game's folder must have its id as its name. The port cannot change once there are accounts.
- **U6:** the keys lie in the machine's state folder, not in a checkout: a second set would lose every account.
- **More than asked:** the way back to an earlier commit, with a copy of the data from before each update; one command
  at a time; the chart's limits and prod's database role.
- **The second reader** found six ways in which a failure could lose the keys, leave nothing running or tell something
  untrue. Each is mended and held by `scripts/uat.int.test.ts`, which runs the commands on a stand-in for Docker.
- **Not tried:** WebKit, a phone, a tunnel, a restart of Docker itself.

What the way to the phone will need, for its own packet:

- **What becomes of the accounts.** Another address is another issuer, so today's accounts would not be found: begin
  anew, or change their key once.
- **A real sign-in.** The mock provider asks for no password: whoever reaches the address can sign in as anybody.
  Google, or an address that only the owner's devices reach.
- **The host and `http://` as settings;** they are fixed in `scripts/uat-plan.ts` and `uat.Caddyfile`.
- **A certificate** for the host and for all names one level below it, renewed by DNS: a new tool, so T3.

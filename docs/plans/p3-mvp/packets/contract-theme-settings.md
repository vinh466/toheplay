# Packet contract-theme-settings: Theme, settings and orientation in the Game Contract

- **Milestone:** M3 of the [P3 plan](../plan.md); REQ-GAMES-007, REQ-GAMES-008; v1 PRD §5.4 (orientation);
  [Q-027](../../../questions.md#q-027-covers-and-hooks-on-the-shelfs-cards) (covers and hooks).
- **Tier:** T3: the Game Contract changes. The owner accepts [ADR-0013](../../../decisions/0013-theme-settings-orientation.md)
  with the pull request.
- **Worker:** the master builds; a `reviewer` at effort high reads the change.
- **Depends on:** nothing. Built together with [play-look](play-look.md), which uses the settings and the shelf's
  fields.
- **Asked:** the owner, 2026-12-19, in chat: "ok làm contract-theme-settings và play-look đi".

## Goal

The hub tells a game the theme at `init` and each change during play, and the sound setting; a game declares its
orientation, a cover and a hook. Protocol 1 stays, and games built before keep working.

## Decisions

| # | Point | Proposal `[A]` |
| --- | --- | --- |
| C1 | Protocol | Stays 1: every addition is optional to readers (contract §10). |
| C2 | Theme in `init` | `theme`, `light` or `dark`, resolved; required of senders, optional to readers; the SDK falls back to the device's. |
| C3 | Changes during play | One new message, `settings` {`theme`, `muted`}, both fields always, after `ready`, never a repeat. |
| C4 | Manifest | `orientation` (`any` by default), `cover` (an image path in the folder), `hook` (`vi`, `en`, 1–60 characters, as v1's hooks). |
| C5 | A setting to change | The sound switch in the game's top bar, per device; the theme follows the device (look §3). |
| C6 | Wrong way | On a phone held the other way, a line to turn it and a pause; never a lock. A phone: a coarse pointer, short side under 500 px. |
| C7 | Covers on the shelf | The hub's CSP gains the game origins in `img-src`. |

## Paths you may change

`docs/decisions/`, `docs/architecture/contracts/game-contract.md`, `docs/architecture/play.md`,
`docs/product/requirements/games.md`, `packages/contract`, `packages/game-sdk`, `packages/game-kit`, `apps/play`,
`games/hello`, `deploy/docker/web.Caddyfile`, `deploy/docker/web-start.sh`, `deploy/smoke.ts`,
`deploy/helm/toheplay/README.md`, this packet, the plan's log.

## Done when

- ADR-0013 proposed; the contract doc, the schemas, the JSON Schema file and the doc's examples agree (the contract's
  tests read the examples).
- The SDK gives `session.theme`, a live `session.muted` and `onSettings`; tests cover an `init` without `theme`.
- The hub sends `theme` in `init` and `settings` on change; unit tests cover the change before and after `ready`.
- Conformance checks that a game takes `settings` and goes on, and starts on an `init` without `theme`; the
  self-test still fails each broken fixture on exactly its checks; `hello` passes in Chromium and WebKit.
- `hello` follows the theme and declares a cover, a hook and `portrait`.
- `pnpm verify`, `pnpm conformance` and `pnpm e2e` pass.

## Report

The ADR, the tests that prove the old-hub and old-game cases, the conformance run, and what the reviewer found.

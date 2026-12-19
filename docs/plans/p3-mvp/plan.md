# P3 — MVP plan

## Goal

Turn the walking skeleton ([M0](../m0-walking-skeleton/plan.md), done 2026-12-14) and the P1 requirements into ordered
milestones and packets that deliver the MVP. Before the games, two owner decisions of 2026-12-19 come first
([log](log.md)): sign-in through Google ([ADR-0012](../../decisions/0012-sign-in-with-google.md)), and prod rebuilt
from nothing, with v1 removed entirely. There are three gates:

1. **Clean prod** — the rebuild, with sign-in, runs in prod; v1 and its data are gone. No invite is sent yet.
2. **First invite** — Ghép Khối, Chạm Ghép, the Play polish and the privacy notice are ready, in prod.
3. **MVP complete** — adds Lấp Ô and error telemetry.

P3 also settles the two specs P1 left to it ([theme and copy](../../product/requirements/play.md) and
[telemetry](../../product/requirements/play.md)) before the work that depends on them. The shared game kit pieces live
in a new framework-free package, `packages/game-ui`; shared design tokens and theme values live in `packages/ui`
`[A]`.

## Inputs

- [Roadmap](../roadmap.md), [P1 plan](../p1-product-reframe/plan.md), [M0 plan](../m0-walking-skeleton/plan.md)
- [Requirements: Play](../../product/requirements/play.md), [Games](../../product/requirements/games.md),
  [Identity](../../product/requirements/identity.md), [Ops](../../product/requirements/ops.md)
- [Game Contract](../../architecture/contracts/game-contract.md), [Play hub](../../architecture/play.md),
  [Architecture overview](../../architecture/overview.md)
- [ADR-0009](../../decisions/0009-private-app-for-friends.md),
  [ADR-0012](../../decisions/0012-sign-in-with-google.md), [ADR-0006](../../decisions/0006-stack-baseline.md),
  [ADR-0005](../../decisions/0005-environments-and-delivery.md)

## Scope

- **In:**
  - the P3 specs (`spec-play-look`, `spec-telemetry`);
  - milestones and packets for every MVP requirement, their tiers and dependencies;
  - the T3 decision gates that must be answered before their packets are written;
  - the first-invite gate and the path past it to MVP completion.
- **Out:**
  - implementation (Build follows each packet);
  - NEXT and LATER work beyond the short section at the end;
  - new owner decisions: every T3 point waits for the owner.

## Calls made here `[A]`

- **Order.** Sign-in (M1) → clean prod (M2) → foundation (M3) → Ghép Khối → Chạm Ghép and first-invite readiness →
  first-invite gate → Lấp Ô → telemetry. Prod comes before the games so the delivery risk is retired early; it is
  closed and no invite goes out until the first-invite gate. The first invite blocks on first-invite items only; Lấp Ô and telemetry follow without delaying it. The owner's
  standing rule (make effective, lean assumptions and work end to end) and the tiers in the P1 plan stand.
- **Kit location.** `packages/game-ui` (`@toheplay/game-ui`): HUD, synthesized sound and haptics, framework- and
  engine-free TypeScript/DOM. `@toheplay/game-sdk` stays the small protocol client (`zod/mini` only). Shared tokens
  and light/dark values live in `packages/ui`, created by the Play look work; the game kit uses the same values.
- **Port risk first.** A research packet reads the v1 games and measures Phaser 4's bundle and frame weight on the
  reference weak phone before the game ports start; adding Phaser 4 to the catalog is a T3 dependency the owner decides
  after that, with an ADR if needed. P1 records that the port cost and weight are not measured yet.
- **Contract additions.** Theme and setting-change messages are one T3 contract packet, together with the orientation
  declaration P1 §5.4 names (protocol 1 cut orientation and no REQ names it). Telemetry messages belong to the
  telemetry spec and its own T3 packet, after the first invite.
- **Privacy notice.** The notice ships before the first invite. The telemetry packet updates it before telemetry ships.
- **Games' shared requirements.** REQ-GAMES-010 (a daily counts days), REQ-GAMES-011 (personal bests on the device) and
  REQ-GAMES-012 (asset licences) are checked in each game's packet; the conformance gate REQ-GAMES-005 applies to every
  game.

## Delivered by M0

No packet below redoes these:

- Play: REQ-PLAY-001, REQ-PLAY-004, REQ-PLAY-005, REQ-PLAY-006, REQ-PLAY-008.
- Identity: REQ-IDENTITY-002 to REQ-IDENTITY-004, REQ-IDENTITY-006 to REQ-IDENTITY-008 (M1 reworks REQ-IDENTITY-001
  and REQ-IDENTITY-009 for sign-in).
- Games: REQ-GAMES-004, REQ-GAMES-005, REQ-GAMES-006.
- Ops: REQ-OPS-001 to REQ-OPS-005, REQ-OPS-007.

The M0 Play hub works, but its shelf and copy are placeholders; `play-look` finishes REQ-PLAY-002, REQ-PLAY-003 and
REQ-PLAY-007 against the P3 spec.

## P3 specs (before the packets that need them)

`spec-play-look` is written first in M3, before `play-look`; `spec-telemetry` before M7. M1 and M2 need neither
(owner, 2026-12-19: the plan is accepted and Build starts with M1).

| Packet | Requirement IDs | Tier | Goal |
| --- | --- | --- | --- |
| `spec-play-look` | REQ-PLAY-009, REQ-PLAY-010 | T2 | Write the deferred spec in the packet: light/dark themes and WCAG AA contrast targets, the 16+ Vietnamese voice and copy strings, the shelf's cards with Play, the frame's one way back, and the iPhone install how-to. Names `packages/ui` tokens. |
| `spec-telemetry` | REQ-PLAY-011, REQ-GAMES-013 | T3 | Write the deferred spec and its ADR: what errors and frame times a game reports, contract messages, first-party storage and retention, the last batch the player sees, and the privacy-notice update. Owner decides before Build. |

## Milestones and packets

Packets that change the lockfile run one at a time. Each packet is written before its worktree starts; T3 packets wait
for the owner's decision.

### M1 — Sign-in with Google

Requirements: REQ-IDENTITY-001, REQ-IDENTITY-009, REQ-IDENTITY-011, REQ-IDENTITY-012; drops REQ-IDENTITY-005 and
REQ-IDENTITY-010 ([ADR-0012](../../decisions/0012-sign-in-with-google.md)).

| Packet | Tier | Depends on | Goal | Main paths |
| --- | --- | --- | --- | --- |
| [`identity-oidc`](packets/identity-oidc.md) | T3 (decided by ADR-0012) | — | Sign-in through one OIDC provider with `openid-client`; invites create profiles on first sign-in; sign-out; link codes and recovery removed; the hub's entry flow; the mock provider in Compose, the E2E harness and the cluster check; chart values and Secret key. | `docs/architecture/identity.md`, `apps/api`, `apps/play`, `packages/api-client`, `deploy/`, docs |

**Done when:** `pnpm verify`, `pnpm e2e` and `pnpm cluster` pass with the mock provider; the owner has signed in
locally through `pnpm dev` with the mock; a `reviewer` at effort high has read the change (ADR-0004 guardrail 3).

### M2 — Clean prod

Requirements: REQ-OPS-001 to REQ-OPS-005 in prod. The owner's words of 2026-12-19 are in the [log](log.md).

| Packet | Tier | Depends on | Goal | Main paths |
| --- | --- | --- | --- | --- |
| [`prod-cutover`](packets/prod-cutover.md) | T3 (decided by the owner, 2026-12-19) | M1 | A runbook the owner follows: remove v1 entirely (Argo CD application, namespace, database and role, secrets, DNS, images); register the Google OAuth client; install the rebuild fresh from a release; smoke test; the K5c O10 measurement on a real iPhone. The master opens the infra repository's pull request; the owner merges it. | `docs/ops/`, `deploy/helm/toheplay/README.md`, `vinetic-spaces/infra` (a pull request) |

**Done when:** the smoke test passes against prod; the owner signed in with Google in prod with an invite made by
`kubectl exec -it`; nothing of v1 is left in the cluster, the database, Infisical or DNS; the iPhone measurement is
recorded in the [log](log.md).

### M3 — Contract additions, Play look and the kit

Requirements: REQ-GAMES-007, REQ-GAMES-008, REQ-GAMES-009, REQ-PLAY-002, REQ-PLAY-003, REQ-PLAY-007, REQ-PLAY-009,
REQ-PLAY-010; P1 §5.4 orientation.

| Packet | Requirement IDs | Tier | Depends on | Goal | Main paths |
| --- | --- | --- | --- | --- | --- |
| `research-port` | — (de-risks REQ-GAMES-001, 002, 003) | T3 | — | Read v1 `games/merge-block` and `games/tap-merge`; measure Phaser 4 bundle and frame weight on the reference weak phone; report a recommendation; owner decides whether Phaser 4 enters the catalog (ADR if needed). | `docs/research/`, throwaway spike |
| `contract-theme-settings` | REQ-GAMES-007, REQ-GAMES-008; P1 §5.4 | T3 | — | ADR and Game Contract update: the hub sends the theme at `init` and on change, sends setting changes during play, and a game declares its orientation; two optional manifest fields, `cover` and `hook`, for the shelf's cards (Q-027); schemas, SDK, hub, fake hub and conformance. | `docs/decisions/`, `docs/architecture/contracts/`, `packages/contract`, `packages/game-sdk`, `packages/game-kit`, `apps/play` |
| `play-look` | REQ-PLAY-002, REQ-PLAY-003, REQ-PLAY-007, REQ-PLAY-009, REQ-PLAY-010 | T2 | `spec-play-look` | Implement the spec: `packages/ui` tokens and light/dark themes with WCAG AA contrast, final Vietnamese copy, shelf cards with Play, one way back, the iPhone install how-to; finish the site copy it touches. | `packages/ui`, `apps/play`, `apps/site`, docs |
| `game-ui` | REQ-GAMES-009 | T2 | `contract-theme-settings`, `play-look` | New `packages/game-ui`: HUD, synthesized sound and haptics for games, using the shared values, and a small canvas kit for the board games (frame loop, tweens, texture cache, pointer to cell, particle burst, shake; no Phaser, Q-026); tests. | `packages/game-ui`, docs |

**Done when:** `pnpm verify` passes; the contract docs, schemas, SDK and fake hub agree; a contrast check covers the
theme tokens; the Play look matches the spec; the research report and the owner's Phaser 4 decision are recorded.

### M4 — Ghép Khối (`merge-block`)

Requirements: REQ-GAMES-001; REQ-GAMES-010, REQ-GAMES-011, REQ-GAMES-012; REQ-GAMES-005 (gate); uses REQ-GAMES-007,
REQ-GAMES-008, REQ-GAMES-009.

| Packet | Tier | Depends on | Goal | Main paths |
| --- | --- | --- | --- | --- |
| `merge-block` | T2 | M3 (`game-ui`'s canvas kit) | Write `docs/product/games/merge-block.md` with the port; implement pure rules, the client, manifest, assets and their licences; apply theme, settings and the kit; daily counts days, personal bests stay in the save; passes conformance. MVP scope per P1; ranked play and the challenge link stay NEXT. | `docs/product/games/`, `games/merge-block/`, root `conformance` script, docs |

**Done when:** the game spec is written; `pnpm conformance` passes the game in Chromium and WebKit; `pnpm verify` and
`pnpm e2e` pass; the game plays from `/play` with offline saves and sync; its JS budget is measured and logged.

### M5 — Chạm Ghép and the first invite

Requirements: REQ-GAMES-002; REQ-GAMES-010, REQ-GAMES-011, REQ-GAMES-012; REQ-GAMES-005 (gate); REQ-OPS-006.

| Packet | Tier | Depends on | Goal | Main paths |
| --- | --- | --- | --- | --- |
| `tap-merge` | T2 | M3 (`game-ui`'s canvas kit) | Write `docs/product/games/tap-merge.md` with the port; same quality bar as M4 for rules, client, manifest, licences, daily count, personal bests, theme, settings, kit and conformance. | `docs/product/games/`, `games/tap-merge/`, root `conformance` script, docs |
| `privacy-notice` | T2 | — | Short notice listing what is stored and claiming only what code and delivery prove; live on the players' host before the first invite. | `apps/site`, `apps/play`, docs |

**Done when (first-invite gate):**

- Ghép Khối and Chạm Ghép pass conformance and the entry → play → offline save → sync end-to-end proof.
- The privacy notice is live; `pnpm verify` and CI are green.
- A release tag publishes the images and chart ([ADR-0005](../../decisions/0005-environments-and-delivery.md)), and
  prod is upgraded to it through the infra repository (prod itself exists since M2).
- The owner sends the first invite; the date is written in this log.

### M6 — Lấp Ô (`fill-blocks`)

Requirements: REQ-GAMES-003; REQ-GAMES-010, REQ-GAMES-011, REQ-GAMES-012; REQ-GAMES-005 (gate).

| Packet | Tier | Depends on | Goal | Main paths |
| --- | --- | --- | --- | --- |
| `fill-blocks` | T2 | M3 (DOM only, no engine) | Write `docs/product/games/fill-blocks.md` with the port; rules, client, manifest, licences, daily count, personal bests, theme, kit and conformance; no streak board (Q-002). | `docs/product/games/`, `games/fill-blocks/`, root `conformance` script, docs |

**Done when:** the game passes conformance and the same checks as M4; `pnpm verify` and `pnpm e2e` pass; its JS budget
is measured and logged.

### M7 — Error and frame-time telemetry

Requirements: REQ-PLAY-011, REQ-GAMES-013; updates REQ-OPS-006.

| Packet | Tier | Depends on | Goal | Main paths |
| --- | --- | --- | --- | --- |
| `telemetry` | T3 | `spec-telemetry`, M5 | Implement the accepted spec: contract messages, game and hub reporting, first-party storage and retention in a `telemetry` API module (`tohe_telemetry`), the player-visible last batch, and the privacy-notice update before it ships. | `docs/architecture/`, `packages/contract`, `packages/game-sdk`, `packages/game-ui`, `apps/api`, `apps/play`, `apps/site` |

**Done when:** the spec's tests pass; no raw telemetry leaves the first-party origin; retention works; the player can
see the last batch; the privacy notice names what is stored; `pnpm verify`, conformance and e2e pass.

## After MVP

Not planned here; the tiers stay in the [P1 plan](../p1-product-reframe/plan.md#tiers). NEXT: passkeys
(REQ-IDENTITY-010), rooms with Tiến Lên, boards and ranked runs (REQ-GAMES-014, REQ-GAMES-015), share links
(REQ-GAMES-016), English, the new-game guide. LATER: Studio and console (Q-016), Vân Du Ký and Vườn Rau. Q-005, Q-010,
Q-016 and Q-020 stay open deliberately, each with its reopen trigger in [questions.md](../../questions.md).

## Done when

- **P3:** this plan, the two P3 specs and the roadmap's milestones are accepted (the plan and ADR-0012 by the owner,
  2026-12-19); each T3 gate has the owner's recorded
  decision before its packet is written.
- **MVP:** the first-invite gate passed once and its log date is recorded; Lấp Ô and telemetry shipped; every MVP
  requirement in the four requirement files passes its tests; the privacy notice includes telemetry.

## Log

See [log.md](log.md).

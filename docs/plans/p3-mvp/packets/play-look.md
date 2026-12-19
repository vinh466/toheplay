# Packet play-look: The look, built

- **Milestone:** M3 of the [P3 plan](../plan.md); REQ-PLAY-002, REQ-PLAY-003, REQ-PLAY-007, REQ-PLAY-009,
  REQ-PLAY-010.
- **Tier:** T2. The spec is [The look](../../../architecture/look.md), accepted on 2026-12-19.
- **Worker:** the master builds; one opencode `build` through `pnpm crew` changes the entry and profile screens' copy
  ([Crew](../../../guides/crew.md)); a `reviewer` at effort high reads the change.
- **Depends on:** `spec-play-look`. Built with [contract-theme-settings](contract-theme-settings.md).
- **Asked:** the owner, 2026-12-19, in chat: "ok làm contract-theme-settings và play-look đi".

## Goal

Every point of the look, in the hub and on the entry page: the tokens and fonts in `packages/ui`, the themes, the
shelf's cards, the top bar's one way back, the final copy, the install cards, and the tests of §8.

## Decisions

| # | Point | Proposal `[A]` |
| --- | --- | --- |
| P1 | Shared styles | `packages/ui` holds `tokens.css`, `fonts.css` and `base.css` (page, type, focus, buttons); each app adds its own. |
| P2 | One source for colours | `contrast.ts` holds the values for the checks; a test keeps `tokens.css` equal to it. |
| P3 | The fonts | v1's four Be Vietnam Pro files (400 and 700, Latin and Vietnamese, 67 320 bytes) and its OFL text, copied from v1's repository. |
| P4 | The contrast check in a browser | `apps/play/e2e/look.spec.ts` computes every text's ratio with `contrastRatio`, in light and dark; axe would be a new dependency (T3, ADR-0006). |
| P5 | Links to the shelf | The router's basename becomes `/play/`, so "‹ Trò chơi" is `/play/`, inside the worker's scope. |
| P6 | Brand on the shelf | Only **Chơi**; the install card's buttons are quiet (look §7, item 4). |

## Paths you may change

`packages/ui` (new), `apps/play`, `apps/site`, `docs/architecture/look.md`, `docs/architecture/play.md`,
`docs/product/requirements/play.md`, this packet, the plan's log.

## Done when

- The checklist of look §7 holds on every screen; the tests of look §8 pass: the contrast test, the install choice and
  the notice clearing in units, and the e2e of the shelf, the back button and both themes.
- `pnpm verify` and `pnpm e2e` pass.

## Report

What was built, the crew runs and their verdicts, what the reviewer found, and what the owner should look at on a
phone.

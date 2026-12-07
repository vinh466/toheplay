# P1 — Product reframe

## Goal

Turn the rough v1 PRD into the rebuild's product spec: what Tò He is, for whom, and which requirements come first.
The owner decides every keep, cut and upgrade; agents prepare options.

## Outputs

- `docs/product/vision.md` (through an ADR, since it is the vision).
- `docs/product/glossary.md`.
- `docs/product/requirements/<area>.md` with `REQ-<AREA>-NNN` IDs and tiers.
- Every v1 open question resolved or deliberately left open in [questions.md](../../questions.md).

## Triage of the v1 PRD

One row per section of [the v1 PRD](../../../archive/v1/tohe-PRD.md). Verdicts: `keep`, `cut`, `upgrade`, `later`,
`undecided`. A verdict needs the owner's word; agents may fill the "Proposal" column.

| v1 § | Section | Proposal | Verdict | Notes |
| --- | --- | --- | --- | --- |
| 1 | Vision | | undecided | Owner 2026-12-07: in-app browser testing (Zalo, Messenger, Facebook) "ko cần làm". v1 vision §1 item 2 names in-app browsers as a must; confirm whether that leaves the vision `[A]` |
| 2 | Principles and non-goals | | undecided | Q-002 |
| 3 | Audience and actors | | undecided | Q-001, Q-004 |
| 4 | Surfaces | | undecided | |
| 5 | Player experience | | undecided | |
| 6 | Accounts, profiles and family | | undecided | |
| 7 | Entries and links | | undecided | |
| 8 | Online rooms | | undecided | |
| 9 | Leaderboards and integrity | | undecided | |
| 10 | Game platform | | undecided | |
| 11 | Asset Studio | | undecided | |
| 12 | Agents as users | | undecided | |
| 13 | Operator console | | undecided | |
| 14 | Telemetry, metrics and health | | undecided | |
| 15 | Email and status | | undecided | Q-005 |
| 16 | Operations requirements | | undecided | Q-003 |
| 17 | Agent-first development model | | undecided | Kept by the owner (v1 PRD §17); adapt in guides |
| 18 | The games | | undecided | Q-007 |
| 19 | Game design principles | | undecided | |
| 20 | Backlog | | undecided | |
| 21 | Lessons learned | | undecided | |
| 22 | Open questions | moved to `questions.md` | keep | Q-001–Q-008 |

## Order [A]

Proposed: vision and audience first (§1–3), because every later verdict depends on who the player is; then the MVP
cut (Q-006); then area by area.

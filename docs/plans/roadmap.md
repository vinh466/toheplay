# Roadmap

The only source of status (ADR-0001). Updated in the same change that moves a phase or milestone.

## Phases

| Phase | Goal | State | Plan |
| --- | --- | --- | --- |
| P0 | Knowledge base: ADR-0001, `AGENTS.md`, skeleton, v1 archive, doc checks | done (2026-12-07) | [p0-knowledge-base](p0-knowledge-base/plan.md) |
| P1 | Product reframe: triage the v1 PRD, resolve open questions, vision, glossary, requirements | done (2026-12-14) | [p1-product-reframe](p1-product-reframe/plan.md) |
| P2 | Architecture and stack: Node/TS stack ADRs, architecture overview | done (2026-12-07; started before P1 at the owner's request) | [p2-architecture](p2-architecture/plan.md) |
| M0 | Walking skeleton: the thinnest slice through every boundary (ADR-0002 growth path) | done (2026-12-14) | [m0-walking-skeleton](m0-walking-skeleton/plan.md) |
| P3 | MVP plan: milestones with requirement IDs and packets, after P1 | done (2026-12-19; the two P3 specs are written in M3 and M7) | [p3-mvp](p3-mvp/plan.md) |
| Build | Milestones from P3 | active (M8) | [p3-mvp](p3-mvp/plan.md#milestones-and-packets) |

States: `not started`, `next`, `active`, `blocked (reason)`, `done (date)`.

## Milestones

From the [P3 plan](p3-mvp/plan.md); each milestone carries its requirement IDs and packets.

| Milestone | Goal | Requirements | Packets | State |
| --- | --- | --- | --- | --- |
| M1 | Sign-in with Google (ADR-0012) | REQ-IDENTITY-001, REQ-IDENTITY-009, REQ-IDENTITY-011, REQ-IDENTITY-012 | `identity-oidc` | done (2026-12-19) |
| M3 | Contract additions, Play look and the kit | REQ-GAMES-007, REQ-GAMES-008, REQ-GAMES-009, REQ-PLAY-002, REQ-PLAY-003, REQ-PLAY-007, REQ-PLAY-009, REQ-PLAY-010 | `research-port`, `contract-theme-settings`, `play-look`, `game-ui` | done (2026-12-19) |
| M5 | The local loop and Chạm Ghép (`tap-merge`) | REQ-GAMES-002, REQ-GAMES-010, REQ-GAMES-011, REQ-GAMES-012 | `local-loop`, `tap-merge`, `tap-merge-modes` | merged (2026-12-28); the owner plays it next |
| M8 | Platform review: UI/UX for 20 and more games, client stacks, architecture, refactoring | REQ-GAMES-017 | `research-ux-20-games`, `research-client-stacks`, `review-architecture`, `platform-decisions`, then `hub-stage`, `game-frame`, `game-delivery`, `shelf-continue`, `game-ui-frame`, `daily-stamp` | active: decided (ADR-0014); the owner chose the hub's new look (Q-031) |
| M9 | The tower defense on Three.js, alone | REQ-GAMES-018, REQ-GAMES-020 to REQ-GAMES-023, REQ-GAMES-025 to REQ-GAMES-031 | `td-slice`, `td-look`, then `td-levels`, `td-sketch`, `td-parts`, `td-settings`; `td-world`, `td-camera`; `td-balance`, `td-art`, `game-sound`, `td-feel`, `whole-screen`, `td-hud`, `td-act`, `td-numbers`, `td-screens`, `td-light`, `td-studio`; `td-bosses`, `td-forms`, `td-content`, `td-content-2` | active: the engine is merged and runs for the owner; the whole game is specified; large maps, a free camera, sixteen lands and five bosses tried and chosen; the six choices on acting and last forms are settings (Q-049 to Q-054); numbers, a meter, a Studio and the way the server grows are tried and written; Q-055 to Q-059, ADR-0016 and ADR-0017 are decided; a HUD of the game's own is designed and accepted (Q-060 to Q-065); levels as files, the tool for sketches, the parts of the page, the settings, the land from the packs, the camera and numbers tried by machines are built; the owner has still to try large lands on a phone; `td-art` is next |
| M10 | Its co-op | REQ-GAMES-019, REQ-GAMES-023, REQ-GAMES-024 | `rooms`, `td-coop`, `td-long`, `packs` | not started; its rules (Q-033, Q-039, Q-040, Q-045 to Q-048), its rooms (ADR-0015) and three players at most (Q-037) are decided |
| M7 | Error and frame-time telemetry | REQ-PLAY-011, REQ-GAMES-013 | `telemetry` | not started |
| M2 | Go-live: clean prod, v1 removed, the privacy notice, the first invite | REQ-OPS-001 to REQ-OPS-005 in prod, REQ-OPS-006 | `prod-cutover`, `privacy-notice` | blocked (the owner decides when; no date, 2026-12-27) |

In the order of work; M2 waits for the owner, not for a milestone. Set aside on 2026-12-27, with their requirements moved
to LATER: M4, Ghép Khối (REQ-GAMES-001), and M6, Lấp Ô (REQ-GAMES-003).

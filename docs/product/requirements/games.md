---
id: REQ-GAMES
title: Games
status: draft
date: 2026-12-14
sources:
  - archive/v1/tohe-PRD.md §9, §10, §11, §18, §19
  - docs/questions.md
  - docs/plans/p1-product-reframe/plan.md
---

# Games

Which games ship and what the platform gives them. Tiers come from
[the P1 triage](../../plans/p1-product-reframe/plan.md#the-games). One line each: tier, where the detail lives,
source. Each contract addition is named here, not designed: it is a contract change (T3), designed with the port of
the game that needs it. `[A]`: the master's call, 2026-12-14.

### REQ-GAMES-001: Ghép Khối (`merge-block`) plays on the Game Contract

LATER `[A]` · game spec written with its port · v1 PRD §18; Q-007, changed by the owner, 2026-12-27

### REQ-GAMES-002: Chạm Ghép (`tap-merge`) plays on the Game Contract

MVP · game spec written with its port · v1 PRD §18; Q-007; owner, 2026-12-14 and 2026-12-27

### REQ-GAMES-003: Lấp Ô (`fill-blocks`) plays on the Game Contract

LATER `[A]` · game spec written with its port · v1 PRD §18; Q-007, changed by the owner, 2026-12-27

### REQ-GAMES-004: `hello` stays the technical reference

MVP · [hello](../games/hello.md) · Q-007

### REQ-GAMES-005: A game is served only if it passes the conformance kit

MVP · [Game Contract §11](../../architecture/contracts/game-contract.md#11-a-game-must-and-must-not-protocol-1) ·
v1 PRD §10.4

### REQ-GAMES-006: Games are first-party only

MVP · [Q-010](../../questions.md#q-010-will-third-parties-build-games) · ADR-0002

### REQ-GAMES-007: Contract addition: the hub tells a game the theme, and when it changes

MVP, first invite · [ADR-0013](../../decisions/0013-theme-settings-orientation.md), [Game Contract §4.3](../../architecture/contracts/game-contract.md#43-hub--game) · both games use it (P1 plan, the games)

### REQ-GAMES-008: Contract addition: the hub tells a game when a setting changes during play

MVP, first invite · [ADR-0013](../../decisions/0013-theme-settings-orientation.md), [Game Contract §4.3](../../architecture/contracts/game-contract.md#43-hub--game) · both games use it (P1 plan, the games)

### REQ-GAMES-009: The kit pieces both games use: HUD, synthesized sound, haptics

MVP, first invite · `packages/game-ui` ([packet game-ui](../../plans/p3-mvp/packets/game-ui.md)), with the canvas kit that replaces Phaser ([Q-026](../../questions.md#q-026-does-phaser-4-enter-the-catalog-for-the-ports)) · v1 PRD §10.6

### REQ-GAMES-010: A daily counts days played, never consecutive days

MVP · [Q-002](../../questions.md#q-002-are-daily-streaks-allowed) · vision principle 3

### REQ-GAMES-011: Personal bests stay on the device, inside each game

MVP `[A]` · the game's own saves · v1 PRD §9

### REQ-GAMES-012: A game names the licence of each third-party asset, from v1's allowed list

MVP `[A]` · the game's folder · v1 PRD §11

### REQ-GAMES-013: Contract addition: a game reports errors and frame times to the hub

MVP, not needed for the first invite · not designed · REQ-PLAY-011; v1 PRD §14

### REQ-GAMES-014: Contract addition: scores and runs

NEXT, with boards · not designed · v1 PRD §9, §10.3

### REQ-GAMES-015: Contract addition: ranked runs replayed on the server

NEXT, with boards · not designed · v1 PRD §9; ADR-0002 rule 4

### REQ-GAMES-016: Contract addition: share links from a game

NEXT `[A]` · not designed · v1 PRD §7

### REQ-GAMES-017: A game is built from its folder alone, and adding one touches no file outside it

MVP · [ADR-0014](../../decisions/0014-a-frame-for-many-games.md), decision 4 · owner, 2026-12-28

### REQ-GAMES-018: A tower defense in 3D, played alone

MVP `[A]` · [the research](../../research/2026-12-28-tower-defense.md); game spec written with its first packet · owner, 2026-12-28

### REQ-GAMES-020: A game's look is its own; the hub imposes none

MVP · the hub is one space and each game decides its own: letters, colours, menus and picture. The platform shares behaviour (the
way back, sound, theme, touch sizes, contrast), not a style `[A]` · owner, 2026-12-28 ([log](../../plans/p3-mvp/log.md))

### REQ-GAMES-021: The tower defense has maps of many shapes and sizes, and a camera each player moves

MVP · islands, valleys, rivers, hills, larger than the screen; drag and zoom; in co-op each player looks where they want · [the trial](../../research/2026-12-28-large-maps-and-co-op.md), sizes and order in [Q-041](../../questions.md#q-041-which-maps-come-first-and-how-large) · owner, 2026-12-28

### REQ-GAMES-019: The tower defense in co-op, for 2 and 3 players

NEXT · a zone with two gates for each player, all roads to one keep; each player's own gold and towers; a common ring around the keep
and up to 3 guest towers in each friend's zone; 20 shared lives for each player ([Q-033](../../questions.md#q-033-by-which-rules-do-two-or-three-hold-the-keep-together)); it rests on working together, and one weak player may lose the game for all (owner, 2026-12-28; how far is [Q-039](../../questions.md#q-039-does-the-road-in-co-op-cross-a-friends-land) and [Q-040](../../questions.md#q-040-how-often-may-one-weak-player-cost-the-game)) ·
needs an ADR on rooms first ([ADR-0015](../../decisions/0015-rooms-that-only-order.md)) · [ADR-0014](../../decisions/0014-a-frame-for-many-games.md), decision 7 · owner, 2026-12-28

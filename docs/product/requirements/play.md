---
id: REQ-PLAY
title: Play
status: draft
date: 2026-12-14
sources:
  - archive/v1/tohe-PRD.md §5, §14
  - docs/decisions/0009-private-app-for-friends.md
  - docs/plans/p1-product-reframe/plan.md
---

# Play

What an invited player sees and does around the games: the entry page, the shelf, the frame, saves, offline and
install. Tiers come from [the P1 triage](../../plans/p1-product-reframe/plan.md). One line each: tier, where the
detail lives, source. `[A]`: the master's call, 2026-12-14.

### REQ-PLAY-001: `/` is a closed entry page for invited players, with no public game pages

MVP · [ADR-0009 §1](../../decisions/0009-private-app-for-friends.md) · v1 PRD §5.3 (cut)

### REQ-PLAY-002: The shelf shows every game, the last one played first and largest

MVP · [Play hub: routes](../../architecture/play.md#routes), [the look §5](../../architecture/look.md#5-the-screens) · owner, 2026-12-28 (flow A;
[Q-031](../../questions.md#q-031-which-look-does-the-hub-take)) · v1 PRD §5.2

### REQ-PLAY-003: A game plays full screen in the frame, with one way back to the shelf

MVP `[A]` · [Play hub: the frame](../../architecture/play.md#the-frame) · v1 PRD §5.4

### REQ-PLAY-004: Saves are written on the device first; nothing waits for the network

MVP · [Play hub: saves](../../architecture/play.md#saves) · vision principle 2

### REQ-PLAY-005: Saves sync to every device holding the profile; an unpushed save is never overwritten

MVP `[A]` · [save sync §7](../../architecture/contracts/save-sync.md#7-client-rules-the-play-app-k5) · v1 PRD §5.6;
ADR-0009 §5

### REQ-PLAY-006: A game opened once plays offline; one never opened says it needs the network

MVP · [Play hub: offline](../../architecture/play.md#offline) · owner, 2026-12-07 (v1 PRD §5.5); ADR-0008

### REQ-PLAY-007: The hub installs as a web app, with a how-to on iPhone

MVP `[A]` · [Play hub: offline](../../architecture/play.md#offline) (install), [the look §6](../../architecture/look.md#6-installing-req-play-007) (the cards) · v1 PRD §5.5

### REQ-PLAY-008: A new hub build never applies during a game; only the current build is supported

MVP · [Play hub: offline](../../architecture/play.md#offline) (updates) · v1 PRD §5.5; owner, 2026-12-14

### REQ-PLAY-009: Light and dark themes follow the device, and every screen meets WCAG AA contrast

MVP `[A]` · [The look](../../architecture/look.md) · v1 PRD §5.8, §21.9

### REQ-PLAY-010: Player-facing copy is English; every game can be switched to Vietnamese from inside it

MVP · [Play hub: a session](../../architecture/play.md#a-session) ·
[ADR-0023](../../decisions/0023-english-first-vietnamese-in-the-game.md) (owner, 2027-01-02)

### REQ-PLAY-011: The hub reports each game's errors and frame times, first party, and the player can see the last batch

MVP, not needed for the first invite · spec in P3 · Q-006 (owner, 2026-12-07); v1 PRD §14

---
id: PRODUCT-vision
title: Tò He product vision
status: accepted
date: 2026-12-07
sources:
  - docs/decisions/0007-product-vision.md
  - docs/decisions/0009-private-app-for-friends.md
  - docs/decisions/0012-sign-in-with-google.md
  - docs/decisions/0014-a-frame-for-many-games.md
  - docs/decisions/0023-english-first-vietnamese-in-the-game.md
  - archive/v1/tohe-PRD.md
  - docs/questions.md
---

# Tò He product vision

Changed only through an ADR (ADR-0001). Decided by [ADR-0007](../decisions/0007-product-vision.md). Section numbers
(§N) refer to [the v1 PRD](../../archive/v1/tohe-PRD.md).

## What Tò He is

Casual mini-game portals are full of ads and interruptions. Tò He is a calm alternative: a frame for twenty and more
games, each built on its own, with no ads and no tracking, playable in a phone browser (v1 PRD §1, changed by
[ADR-0014](../decisions/0014-a-frame-for-many-games.md)). A small game plays in seconds; a heavy one shows its own loading.

- **The name.** *Tò he* are Vietnamese figurines made of coloured rice dough: small, bright and shaped quickly. Each
  game is one such figurine (v1 PRD §1).
- **Origin.** It started as one family's corner and is now a private app for friends the owner invites (ADR-0009).
  It is also the
  owner's learning project for building a durable technical foundation (v1 PRD §1). The family corner is history,
  not the audience (Q-001).

## Why a rebuild

The rebuild is a new full-stack design on Node.js / TypeScript, made from scratch. It is not a port of the v1 .NET
backend (owner, 2026-12-13, quoted in [ADR-0007](../decisions/0007-product-vision.md); ADR-0001). It aims to be:

1. **Robust**: it keeps working when parts fail, such as the network, the API or a game.
2. **Stable**: it changes without breaking what already works.
3. **Fast to extend**: a new game or feature lands quickly and safely. This is not a goal to scale beyond one API
   instance (see Non-goals; owner, 2026-12-13).

v1 (its PRD and code) is an input to compare against, not a default to copy.

## Who it is for

- **Players aged 16 and over** who have used web apps before come first (v1 PRD §3; Q-001, option 2).
- **Family is a later layer**, not the front (v1 PRD §3, §21.1–2; Q-001). For now there is one profile per person
  and no child profiles; a family layer needs a new ADR (ADR-0009).
- **Every game declares its own age** (Q-001).
- **Languages:** English is the first; in a game the player may switch to Vietnamese
  ([ADR-0023](../decisions/0023-english-first-vietnamese-in-the-game.md)).
- **What a 16+ player needs** (v1 PRD §3):
  - after a one-time entry (the owner's invite code, a username and a Google sign-in), play in seconds without
    signing in again, and see what a game is before starting it;
  - one username, chosen once, which friends see;
  - a new phone that gets the profile back by signing in with the same Google account
    ([ADR-0012](../decisions/0012-sign-in-with-google.md));
  - a link that brings a friend who is already in to the same table or the same game.
- These needs follow [ADR-0009](../decisions/0009-private-app-for-friends.md): a private app for friends, entered
  with an invite code.
- Actors are defined in [the identity spec](../architecture/identity.md#21-actors-and-objects).

## The player's loop

1. Open the owner's invite link, pick a username and sign in with Google, once.
2. Play at once; the device stays in.
3. On another phone, sign in with the same Google account to bring the profile there.
4. Bring a friend who is in to the same game with a link.

(v1 PRD §1, changed by [ADR-0009](../decisions/0009-private-app-for-friends.md) and
[ADR-0012](../decisions/0012-sign-in-with-google.md))

## What it must be good at

1. **Instant play on a phone.** Installable as a PWA, and offline after the first visit (v1 PRD §1).
2. **Reaching someone with a link** on Android and iPhone browsers. In-app browsers (Zalo, Messenger, Facebook) are
   best effort: not tested, not promised (ADR-0007; owner, 2026-12-07, in the
   [P2 log](../plans/p2-architecture/log.md)).
3. **Many games in one place**, sharing one catalog, profiles, saves and scores. Public boards hold only results
   the platform trusts (v1 PRD §1).
4. **Fast game creation with AI help.** AI agents are the main builders of games and assets (v1 PRD §1).
5. **Technology freedom for each game**, behind one stable contract (v1 PRD §1).

## Principles

From v1 PRD §2, kept as written (ADR-0007), except principle 1, which
[ADR-0009](../decisions/0009-private-app-for-friends.md) and [ADR-0012](../decisions/0012-sign-in-with-google.md)
amend.

1. **Play first.** After the one-time entry (which includes a Google sign-in), no sign-in before playing: a link
   always plays at once for a player who is in and never hits a sign-in wall.
2. **Offline first.** Saves and scores are written on the device first and nothing waits for the network. A ranked
   run needs the network only to start.
3. **Calm.**
   > "Engagement here never means pressure: no streaks that punish, no countdowns, no guilt, no currency."
   > (v1 PRD §2)

   **Streaks** (Q-002, option 2): a daily may count days played, stamps or badges. It never counts consecutive days,
   and a missed day never removes anything.
4. **Totals, never a person.** Telemetry is first-party, technical and visible to the player.
5. **Games are guests.** A game is sandboxed, declares what it needs, and never talks to the server directly.
6. **Humans make final decisions.** Agents draft and humans approve: assets, rejected results, account deletion.

## Non-goals

From v1 PRD §2, kept as written (ADR-0007), except real-time play, which
[ADR-0014](../decisions/0014-a-frame-for-many-games.md) amends.

- No ads, no in-app purchases, no subscriptions, no monetisation of any kind. PB-08 (voluntary support) would need a
  change to this vision first, which takes an ADR (ADR-0001).
- No third-party analytics or scripts.
- No free-text chat, social feed, friends list, or content uploaded by players. Online rooms have preset reactions
  only.
- No real-time play against each other. Turn-based tables, and real-time co-op for 2 to 3 friends, are the goal.
- No native apps: "the installed PWA is the app".
- No scale beyond what one API instance serves.

## Go/no-go test

Tò He works when (v1 PRD §1, first test rewritten by ADR-0007):

- a player plays a real game on the reference weak phone (Galaxy A55 on Samsung Internet, v1 PRD §21.11), with
  synced saves, and it still works with the API off;
- an AI agent builds a second game from the docs alone;
- maintaining it "still feels like fun, not a chore".

## Still open

- **Games by third parties:** [Q-010](../questions.md#q-010-will-third-parties-build-games). Until it is answered,
  games are first-party only (ADR-0002).

What ships first and which games come back are plan facts, not vision: see
[Q-006](../questions.md#q-006-what-is-the-mvp), [Q-007](../questions.md#q-007-which-games-come-back) and
[the roadmap](../plans/roadmap.md).

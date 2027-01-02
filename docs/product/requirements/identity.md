---
id: REQ-IDENTITY
title: Identity
status: draft
date: 2026-12-19
sources:
  - docs/decisions/0009-private-app-for-friends.md
  - docs/decisions/0012-sign-in-with-google.md
  - docs/architecture/identity.md
  - docs/plans/p1-product-reframe/plan.md
---

# Identity

Who may play and how a person keeps one username across devices. The model is
[ADR-0009](../../decisions/0009-private-app-for-friends.md), with sign-in by
[ADR-0012](../../decisions/0012-sign-in-with-google.md); the detail is [the identity spec](../../architecture/identity.md).
One line each: tier, where the detail lives, source.

### REQ-IDENTITY-001: A profile is created only by a first sign-in that carries the owner's invite code and a free username

MVP · [identity §4.1](../../architecture/identity.md#41-sign-in-and-enter) · ADR-0009 §4, ADR-0012 §2

### REQ-IDENTITY-002: Invite codes are issued by the owner and by players the owner allows, let in as many new people as was chosen (1 to 20), expire after 7 days, and travel in the URL fragment

MVP · [identity §3.3](../../architecture/identity.md#33-invite_codes-k8b) · ADR-0009 §4, ADR-0022, ADR-0025

### REQ-IDENTITY-003: One person has one profile and one username, unique and not renamed at MVP

MVP · [identity §2.2](../../architecture/identity.md#22-usernames) · ADR-0009 §2

### REQ-IDENTITY-004: A device holds one profile at a time; after entry it plays without the network

MVP · [identity §4.2](../../architecture/identity.md#42-use-a-profile-the-resolver-and-me-k8) · ADR-0009 §3

### REQ-IDENTITY-005: Dropped: link codes

Dropped by ADR-0012 §5; signing in on another device (REQ-IDENTITY-011) replaces it. The ID is not reused.

### REQ-IDENTITY-006: Switching a device's profile asks first and sets the old profile's unpushed saves aside

MVP · [identity §4.4](../../architecture/identity.md#44-switch-the-profile-of-a-device-k8b) · ADR-0009 §7

### REQ-IDENTITY-007: A player can delete their profile; a profile unused for 90 days is deleted

MVP · [identity §4.5](../../architecture/identity.md#45-delete-a-profile-retention-k8-k8b) · v1 PRD §6; Q-020

### REQ-IDENTITY-008: No IP address is stored, and no limit keys on IP

MVP · [identity §6](../../architecture/identity.md#6-rate-limits) · ADR-0009 §4

### REQ-IDENTITY-009: The owner manages invites, who may invite, a profile's sign-out and the limits by command

MVP · [identity §4.6](../../architecture/identity.md#46-owner-commands-k8b) · ADR-0009 §4

### REQ-IDENTITY-010: Dropped: passkeys

Dropped by ADR-0012 §5. The ID is not reused.

### REQ-IDENTITY-011: Every profile is bound to one Google account; signing in with it puts the profile on any device

MVP · [identity §4.1](../../architecture/identity.md#41-sign-in-and-enter) · ADR-0012 §1–§4

### REQ-IDENTITY-012: A player can sign a device out

MVP · [identity §4.3](../../architecture/identity.md#43-sign-out) · ADR-0012 §6

### REQ-IDENTITY-013: A player the owner allows makes an invite in the hub, to the shelf or to one game

MVP · [identity §4.7](../../architecture/identity.md#47-invite-from-the-hub) · ADR-0022

### REQ-IDENTITY-014: Someone without an account sees only the name and the sign-in, and is told no more after it

MVP · [Play hub: entering](../../architecture/play.md#entering) · ADR-0022

### REQ-IDENTITY-015: A player invites a friend from inside a game, to that game, without leaving it

MVP · [Play hub: a session](../../architecture/play.md#a-session) · ADR-0024

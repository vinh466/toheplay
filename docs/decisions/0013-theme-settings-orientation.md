---
id: ADR-0013
title: The Game Contract tells a game the theme and settings, and a game declares its orientation, cover and hook
status: accepted
date: 2026-12-19
deciders: owner
sources:
  - docs/architecture/contracts/game-contract.md
  - docs/architecture/look.md
  - docs/product/requirements/games.md
  - docs/plans/p3-mvp/plan.md
  - docs/plans/p3-mvp/packets/contract-theme-settings.md
  - docs/questions.md
  - archive/v1/tohe-PRD.md
---

# ADR-0013: The Game Contract tells a game the theme and settings, and a game declares its orientation, cover and hook

## Context

- REQ-GAMES-007 and REQ-GAMES-008 (MVP, first invite): the hub tells a game the theme, and when it changes; and when a
  setting changes during play. Both games of M4 and M5 use them.
- v1 PRD §5.4: "The app never locks orientation; each game declares its own. A portrait game on a phone held sideways
  shows “Xoay dọc máy để chơi”". Protocol 1 left orientation out, and no REQ names it; the P3 plan puts it in this
  packet.
- [Q-027](../questions.md#q-027-covers-and-hooks-on-the-shelfs-cards), resolved 2026-12-19: two optional manifest
  fields, `cover` and `hook`, for the shelf's cards. The owner, in chat: "ok theo đề xuất hết, merge PR 34 đi".
- [The look](../architecture/look.md) §3: the hub follows the device's theme through `prefers-color-scheme`; it has
  no theme switch of its own.
- The contract's §10: an optional field, a new message type a receiver may ignore, or an optional manifest field keeps
  protocol 1; a manifest field is added to the schema before any game uses it. No game build has shipped to players.
- The owner asked for the packet, 2026-12-19, in chat: "ok làm contract-theme-settings và play-look đi"; and accepted
  this ADR as proposed, with the sound switch of decision 5, on pull request #35, 2026-12-19, in chat: "ok theo đề xuất hết, merge PR 35 đi" (ok,
  all as proposed; merge PR 35).

## Options

1. **Stay in protocol 1.** Add `theme` to `init`, a new hub → game message `settings`, and three optional manifest
   fields. Old games ignore what they do not know; a game reads an `init` without `theme` from an older cached hub.
2. **Protocol 2.** Make `theme` required in every reader. The hub would then support 1 and 2 (§10), for no gain: no
   reader needs `theme` to be required.
3. **A theme for each game to pick, with no hub message.** A game reads `prefers-color-scheme` itself. It cannot follow
   a hub setting, and the sound setting still needs a message.

## Decision

Option 1. Protocol 1 stays.

1. **`init` carries `theme`**: `light` or `dark`, the theme the hub shows now, resolved (never "system"). Senders send
   it (the exact schema requires it); readers take an `init` without it, and the SDK then uses the device's
   `prefers-color-scheme`.
2. **A new message, hub → game, `settings`**: `theme` and `muted`, both always present. The hub sends it on the port,
   after `ready`, each time one of them changes; a change between `init` and `ready` is sent right after `ready`. It
   never repeats what the game already has. The game follows it at once, without a restart.
3. **The SDK's session** gives `theme` and `muted` as they are now, and `onSettings(callback)`, called once per change
   with both values.
4. **The manifest gains three optional fields:**
   - `orientation`: `any` (the default), `portrait` or `landscape`. The hub never locks the screen; when a phone is
     held the other way, it covers the game with a line to turn it ("Xoay dọc máy để chơi." or "Xoay ngang máy để
     chơi.") and pauses it, and resumes it when the phone is turned back.
   - `cover`: a relative path to an image in the game's folder (`.png`, `.jpg`, `.jpeg`, `.webp`, `.avif` or `.svg`),
     the same path rules as `entry`. The hub shows it on the shelf's card, at 16:9, from the game's origin; without
     one the card keeps the colour band of the look §5.
   - `hook`: `vi` and `en`, each 1 to 60 characters, one line under the title on the card. v1 capped a hook at 60
     characters ("One line, ≤ 60 characters", v1-ADR-0057 and v1's voice guide).
5. **`muted` gets a switch.** The hub's game screen gets a sound button in its top bar ("Tắt tiếng" / "Bật tiếng"),
   kept per device in `localStorage`. Until now `muted` was always `false`. `[A]`: the master's addition to the look
   §5, so the setting this ADR sends can change.
6. **Conformance** checks that a game takes `settings` during play and goes on, and that it starts on an `init`
   without `theme`.

## Consequences

- A game built before this ADR keeps working: it ignores `settings` and the new `init` field, and the hub's manifest
  check accepts its manifest (every new field is optional).
- A game built with the new SDK keeps working with an older cached hub: `theme` falls back to the device's, and no
  `settings` arrives.
- The hub's CSP must allow images from the game origins (`img-src`) for covers.
- Settings beyond theme and sound (vibration, reduced motion) are new fields of `settings` later, each optional, still
  protocol 1.
- `hello` moves from 0.1.0 to 0.2.0: it follows the theme and declares `portrait`, a cover and a hook.

---
id: ADR-0008
title: One origin per game, under the players' domain
status: accepted
date: 2026-12-13
deciders: owner
supersedes: ADR-0002 in part (the shape of the games. host)
sources:
  - docs/research/2026-12-07-offline-game-files.md
  - docs/questions.md
  - docs/architecture/contracts/game-contract.md
  - docs/decisions/0002-architecture-backbone.md
  - docs/plans/m0-walking-skeleton/packets/k5a-play-hub.md
---

# ADR-0008: One origin per game, under the players' domain

## Context

- The owner's verdict on v1 PRD §5.5 (2026-12-07, [P1 log](../plans/p1-product-reframe/log.md)): a game the player
  opened once plays offline at MVP. The vision says "offline after the first visit"
  ([ADR-0007](0007-product-vision.md)).
- [ADR-0002](0002-architecture-backbone.md) serves every game from one `games.` host, under `/<id>/<version>/`, in
  `<iframe sandbox="allow-scripts">`. The game document has an opaque origin.
- Measured in Chromium 159 and WebKit 27.2 ([the offline game files note](../research/2026-12-07-offline-game-files.md),
  §4): no service worker serves an opaque-origin frame, neither the hub's nor one on the games host. Two approaches
  played `games/hello` offline in both engines: the hub inlining the game into `srcdoc`, and a per-game origin with
  `allow-same-origin` and the game's own service worker.
- The note assumed `[A]` that a per-game origin needs a registrable domain of its own, so that a game cannot toss
  cookies to the players' host. The identity module already uses only `__Host-` cookies, which no subdomain can set or
  overwrite, and checks `Origin` on every state-changing request (identity §5.3, built in K8).

## Options

The options of Q-024, with the domain question split out:

1. **HTTP cache only.** No change; no guarantee.
2. **The hub stores and inlines the game.** Keeps the opaque origin. Every game build must inline its assets and never
   fetch its own files; the CSP moves into a weaker meta tag; online and offline paths differ.
3. **One origin per game, with its own service worker.**
   - 3a. **Under a separate registrable domain.** No cookie tossing at all. Costs a second domain, its DNS and
     certificate.
   - 3b. **Under the players' domain**, `<game-id>.games.<players' domain>`. One domain, one wildcard certificate.
     A game can set cookies on the players' domain; the conditions below make that harmless.
4. **Offline game files after MVP.** Reverses the §5.5 verdict.

## Decision

The owner, 2026-12-13, in chat: "D3 phương án 3 chung domain" (D3: option 3, one shared domain). Option 3b.

1. **Where a game lives.** Each game is served from its own origin:
   `https://<game-id>.games.<players' domain>/<version>/<entry>`. Dev uses `<game-id>.games.toheplay.localhost`.
2. **The frame.** The hub frames a game with `sandbox="allow-scripts allow-same-origin"`. The frame is cross-origin to
   the hub, so `allow-same-origin` gives the game its own origin, never the hub's. Two games never share a host.
3. **Offline.** A game may register its own service worker on its origin. The SDK or the kit provides a default one
   (K5c). Until K5c, a game plays online and saves offline, as M0 requires.
4. **Origin checks.** The hub accepts a message only when `event.source` is the frame and `event.origin` is the
   game's origin. `init` and every later message target the game's origin. The `MessagePort` session (Q-023) is
   unchanged.
5. **CSP.** The games host sends the game's CSP as a header, with `sandbox allow-scripts allow-same-origin` and
   `frame-ancestors` set to the players' origin.
6. **Sharing one registrable domain is safe under four conditions.** Each is a rule, and a test proves it:
   1. every cookie the platform sets uses the `__Host-` prefix;
   2. the API reads only `__Host-` cookies and ignores every other cookie;
   3. a state-changing request needs an `Origin` equal to the players' origin (identity §5.3);
   4. the conformance kit fails a game that writes a cookie.
7. **"Persist only through `save()`"** (contract §11) is no longer enforced by the browser: a game has storage on its
   own origin. The conformance kit checks it instead, and games stay first-party (Q-010).
8. **Delivery.** One `games` service serves every game. The edge routes `*.games.<players' domain>` to it by host.
   The infra team provides wildcard DNS and a wildcard certificate before K9 deploys.

## Consequences

- **Easier.** Offline game files work the platform's normal way. A game keeps the whole web platform (WebAssembly,
  audio, fetching its own files). There is one code path for online and offline.
- **Harder.**
  - A faulty or hostile game can set many cookies on the players' domain. It cannot read or overwrite a `__Host-`
    cookie, but it can make the same player's requests too large, and enough cookies can push `__Host-tohe_dev` out
    of the browser's cookie store `[A]`: that device then loses its credential and needs a link code or the owner to
    take its profile back. The kit's no-cookie check and the review of first-party games (Q-010) are the guard.
  - If the players' host is a subdomain of a registrable domain that also serves the owner's other services, games
    share that domain with them too. Those services must follow the same cookie rules, or Tò He gets a domain of its
    own `[A]`.
  - A game's storage is partitioned as a cross-origin frame. WebKit gives a cross-origin frame 10% of the main
    frame's origin quota (webkit.org, 2023-08-10, cited in the note). K5c measures it on a real iPhone.
  - Rules the browser enforced before (no storage outside `save()`) become checks of the kit.
- **What changes elsewhere:**
  - Game Contract §6.1 (G4), §6.2, §6.3 and §11; ADR-0002's games host shape is superseded by this ADR;
  - the architecture overview;
  - packet K5a (H3, H4: how the hub frames a game), the conformance kit (a host per game, the cookie check), the dev stack
    (a host per game in Caddy), K9 (routing by host, the wildcard certificate);
  - Q-024 is resolved.

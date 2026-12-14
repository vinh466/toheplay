---
id: ADR-0010
title: Game hosts one level below the players' host
status: accepted
date: 2026-12-14
deciders: owner
supersedes: ADR-0008 in part (decision 1, where a game lives; decision 8, delivery)
sources:
  - docs/decisions/0008-one-origin-per-game.md
  - docs/architecture/contracts/game-contract.md
  - docs/plans/m0-walking-skeleton/packets/k9a-images-chart.md
  - docs/plans/m0-walking-skeleton/log.md
---

# ADR-0010: Game hosts one level below the players' host

## Context

- [ADR-0008](0008-one-origin-per-game.md) gives each game its own origin, `https://<game-id>.games.<players'
  domain>`, two levels below the players' domain, and asks the infra team for a wildcard certificate.
- Prod's TLS ends at Cloudflare. Its free Universal SSL covers the zone's apex and one level of subdomain only, so
  `*.games.toheplay.io.vn` needs a paid certificate (Advanced Certificate Manager) or a custom one (infra repository
  `vinetic-spaces/infra` at `231c654`, its ADR-0001; read by a `scout` on 2026-12-14). The infra repository has no
  wildcard certificate and no wildcard DNS record today.
- The players' host in prod is the zone's apex, `toheplay.io.vn` (the same scout, `apps/tohe/README.md`).
- A DNS label holds at most 63 characters (RFC 1035 §2.3.4). The Game Contract allows ids of up to 63
  (`MAX_ID_LENGTH`, `packages/contract/src/manifest.ts`).
- A Content-Security-Policy host source may only wildcard its leftmost label (`*.example.com`); `game-*.example.com`
  is not a valid source (CSP Level 3, host-source grammar).
- What ADR-0008 decided beyond the host's shape still holds and is not reopened here: one origin per game, the
  sandbox, the origin checks, the games' CSP, the four cookie rules of decision 6, the game's own service worker.

## Options

1. **Keep `<id>.games.<players' host>`, buy Advanced Certificate Manager.** No code change; a monthly cost and a
   dependency on a paid Cloudflare feature.
2. **`<id>.<players' host>`.** The shortest names, free under Universal SSL. Game ids then share one namespace with
   every platform host (`www`, `docs`, `console`, `studio`, `status`, ...): each needs a reserved id, forever.
3. **`game-<id>.<players' host>`** (chosen). Free under Universal SSL; the `game-` prefix keeps games apart from
   platform hosts. Ids lose 5 characters.

## Decision

The owner, 2026-12-14, in chat: "ta dùng subdomain 1 cấp thôi, kiểm tra và kế hoạch lại cho việc này sạch từ đầu
giúp tôi nhé" (we use one-level subdomains only; check it and plan it again, cleanly, from the start). The owner chose
one level; the master chose option 3 and the details below `[A]`.

1. **Where a game lives.** `https://game-<game-id>.<players' host>/<version>/<entry>`. Dev:
   `https://game-<id>.toheplay.localhost:8443`; the cluster check: `https://game-<id>.toheplay.localhost`. The hub
   derives the origin from its own host, as before. Replaces ADR-0008 decision 1.
2. **Ids fit a DNS label.** `MAX_ID_LENGTH` becomes 58, so `game-<id>` is at most 63 characters. No game today has an
   id that long `[A]`.
3. **The prefix belongs to games.** No platform host starts with `game-`.
4. **Delivery.** One `games` service serves every game, as before. The Ingress names each known game's host
   (`knownGames`), so a host the chart does not list never reaches it. DNS: one proxied wildcard record
   `*.<players' host>` in Cloudflare, under Universal SSL; a host no Ingress names gets the edge's `404`. Replaces
   ADR-0008 decision 8: no wildcard certificate is needed.
5. **The players' host frames only known games.** Its CSP lists each known game's origin in `frame-src`, from the
   chart's `knownGames`, instead of a host wildcard or the request's `Host`.

## Consequences

- **Easier.** No paid certificate; the edge serves only listed hosts; `frame-src` names exact origins, which also
  removes the request's `Host` from the header (K9b's review note).
- **Harder.**
  - A game id longer than 58 characters is refused by the contract.
  - A new game needs a release of the chart (its `knownGames`) before its host answers, which a new game needs
    anyway for the hub's build.
  - Games and the owner's other first-level hosts under the same zone share one wildcard DNS record. Each keeps its
    own explicit record, which wins over the wildcard.
  - The cookie analysis of ADR-0008 decision 6 is unchanged: games were already on the players' registrable domain.
- **What changes elsewhere:**
  - Game Contract §3 (`MAX_ID_LENGTH`) and §6 (the origin's shape); the JSON Schema it generates;
  - `apps/play` (`src/origins.ts`), `packages/game-kit` (`gameIdFromHost`, the host server), the dev Caddyfile, the
    `web` Caddyfile, the chart (Ingress, `frame-src`), the cluster check, the smoke test, the E2E deployed mode;
  - the architecture overview, `play.md`, the development guide, the chart README;
  - ADR-0008 decisions 1 and 8 are superseded by this ADR; the rest of ADR-0008 stands.

# M0 — Walking skeleton

## Goal

The thinnest working slice that crosses every boundary of ADR-0002, as ADR-0008 and ADR-0009 reshape it:

1. A closed entry page for invited players ([ADR-0009](../../decisions/0009-private-app-for-friends.md)).
2. A player enters with the owner's invite code and a username, once.
3. `/play` loads one game from its own origin, `game-<id>.<domain>` (ADR-0010), in a sandboxed iframe
   ([ADR-0008](../../decisions/0008-one-origin-per-game.md)).
4. The game completes the handshake and calls `save()` while offline.
5. The save reaches the API and PostgreSQL under the player's profile once the network is back.

It ships with CI, a minimal conformance check, a local dev stack, images and a Helm chart.
After M0 every later area is "add a module or a package", never "change the shape".

## Scope

- **In:**
  - the monorepo and toolchain (ADR-0006);
  - Docker Compose for dev (ADR-0005);
  - the API skeleton with Kysely and migrations;
  - a minimal Game Contract (handshake, save, pause);
  - the SDK, the pure rules package and one minimal game;
  - the Play app with offline saves and sync;
  - the Site app as a closed entry page;
  - the identity spec, and its M0 part: one profile per device, username, invite and link codes;
  - Dockerfiles and the chart.
- **Out:**
  - passkeys (the optional account of ADR-0009; after M0), the owner's console;
  - the privacy notice (ADR-0009 §1): done last, before the first friend is invited (the owner, 2026-12-13). It
    comes with the proof that the edge, `web` and `games` keep no client IP in their logs, so that every line of
    it is true;
  - rooms, boards, ranked runs;
  - Studio, console;
  - i18n beyond the placeholder, design tokens;
  - everything P1 has not decided.

## Packets

Packets that change the lockfile run one at a time, in the queue order of the latest [log](log.md) entry that sets
it. Docs-only packets may run alongside.

| Packet | Goal | Main paths | Tier | Depends on | State |
| --- | --- | --- | --- | --- | --- |
| [K1](packets/k1-foundation.md) | Monorepo, toolchain, `pnpm verify`, CI | root config, `packages/contract` (stub), `.github/workflows/` | T2 | — | done (2026-12-07) |
| [K7](packets/k7-identity-spec.md) | Identity spec: model, flows, threat model, ASVS checklist, test plan | `docs/architecture/identity.md` | T3 (owner reads) | — | done (2026-12-07) |
| [K2](packets/k2-dev-stack.md) | Local dev stack: Compose with Postgres (project `toheplay`, not port 5432), `.env.example`, dev guide | `deploy/compose/`, root scripts | T1 | K1 | done (2026-12-07) |
| [K3](packets/k3-api-skeleton.md) | API skeleton: Hono + zod-openapi, health, Kysely, migrations, module layout, boundary check, OpenAPI checked in, Testcontainers test | `apps/api/`, `scripts/` | T2 | K1, K2 | done (2026-12-07) |
| [K4](packets/k4-game-contract.md) | Game Contract (minimal), `game-sdk`, `rules` (seeded RNG; same rules run in a Node worker), `games/hello` | `packages/contract`, `packages/game-sdk`, `packages/rules`, `games/hello`, `docs/architecture/contracts/` | T3 (contract) | K1 | done (2026-12-07) |
| [K8](packets/k8-device-profiles.md) | Device profiles: the `identity` module (M0 part of the identity spec), the per-module outbox and pg-boss jobs | `apps/api/src/modules/identity`, `apps/api/src/platform` | T3 | K3, K7 accepted | done (2026-12-13, PR #14) |
| [K11](packets/k11-save-sync.md) | Saves: the `saves` module, its endpoints and the save-sync spec | `apps/api/src/modules/saves`, `docs/architecture/contracts/save-sync.md` | T3 | K4, K8 | done (2026-12-13, PR #17) |
| [K8b](packets/k8b-identity-private.md) | Identity for a private app (ADR-0009): one profile per device, username, invite and link codes, the owner's command; no limit keyed on IP, no IP stored | `apps/api/src/modules/identity`, `apps/api/src/platform` | T3 | K8, K11; the owner reads the rewritten identity spec first (ADR-0004 guardrail 1) | done (2026-12-13) |
| [K5a](packets/k5a-play-hub.md) | Play hub: `/play/<id>` SPA, sandboxed game host with origin checks, the `MessagePort` session (Q-023), saves on the device first (Dexie) | `apps/play/`, `packages/game-sdk` | T2 (H1, H5, H9, H10: T3) | K4, K10, K11; ADR-0008 | done (2026-12-13, PR #21) |
| [K5b](packets/k5b-play-sync.md) | Play sync and the entry flow (invite or link code, username), save push and pull (pull ≤ 2.5 s, never overwrite unpushed), the automated offline-save end-to-end test in CI | `apps/play/` | T2 | K5a, K8b, K11 | done (2026-12-14) |
| [K5c](packets/k5c-offline.md) | Offline game files and PWA install: the hub's and each game's own service worker (ADR-0008), a required offline check in the kit; the real-iPhone measurement after K9 | `apps/play/`, `packages/game-sdk`, `packages/game-kit` | T2 (O7: T3, owner yes 2026-12-13) | K5a | done (2026-12-13) |
| [K6](packets/k6-site-app.md) | Site app: one game page, metadata check at build, JS budget measurement (former S4) | `apps/site/` | T2 | K1, K4 (manifest) | done (2026-12-13, PR #15) |
| [K6b](packets/k6b-closed-site.md) | Closed site (ADR-0009): entry page, noindex, no game pages | `apps/site/` | T2 | K6 | done (2026-12-13, PR #20) |
| [K10](packets/k10-conformance.md) | Minimal conformance: `games/hello` under Playwright with the production CSP; handshake ≤ 10 s; no outside requests | `packages/game-kit/` | T2 (C5: T3) | K4 | done (2026-12-13, PR #16) |
| [K9a](packets/k9a-images-chart.md) | Images and chart: Dockerfiles (`api`, `web`, `games`), the Helm chart with the migration Job, the operator's docs; CI builds the images and runs `helm lint`/`template`. Fits prod's Postgres budget: connection limit 10, one API replica with `strategy: Recreate`, `TOHE_KNOWN_GAMES` set (K11). Routes `*.games.<domain>` by host to the games service and sends `X-Robots-Tag: noindex` on every response and `Referrer-Policy: no-referrer` on `/play` (ADR-0008, ADR-0009); the API image carries the owner's command (`kubectl exec -it`, never a Job); `TOHE_IDENTITY_CODE_KEY` as a Secret; the cache headers [play.md](../../architecture/play.md#offline) asks of the players' host | `deploy/`, `.github/workflows/` | T2 | K3, K5a, K5c, K6b, K8b | done (2026-12-14) |
| [K9b](packets/k9b-cluster-proof.md) | Proof on a cluster: CI installs the chart on a throwaway k3d cluster, runs the migration Job, gets `200` from `/api/health/ready` and runs K5b's end-to-end test against it; the full CSP of the players' host; a release tag publishes the images and the chart; the versioning scheme (ADR-0005). The measurement on a real iPhone (K5c, O10) follows the first deploy, by the owner | `.github/workflows/`, `deploy/` | T2 | K5b, K9a | done (2026-12-14) |
| [K9c](packets/k9c-hosts-and-schemas.md) | Before the first deploy: games at `game-<id>.<players' host>` (ADR-0010) and every schema under `tohe_` (ADR-0011), in code, tests, images, chart and docs | `apps/`, `packages/`, `deploy/`, `docs/architecture/` | T2 (T3 points decided by the owner, 2026-12-14) | K9b | done (2026-12-14) |

## Done when

- From a clean clone on Node 26:
  - `pnpm install --frozen-lockfile` and `pnpm verify` pass;
  - `pnpm dev` with the Compose stack plays `games/hello` from the entry page through `/play`, after the entry
    flow with an invite code made by the owner's command;
  - a save made offline reaches Postgres after reconnecting.
- The last point is also an automated browser test in CI (K5b): make an invite code, enter with a username, open
  `/play/hello`, go offline, save, reconnect, and find the save in Postgres. A manual run alone does not count.
- CI is green: verify, conformance, image builds, chart lint, and the chart installed on a throwaway k3d cluster with
  the migration Job run, `/api/health/ready` at `200` and the end-to-end test passing against it (K9a, K9b).
- The JS budget for the entry page and for `/play` is measured and logged.
- Offline game files (K5c) are not part of M0's proof: M0 loads the game online, then saves offline (PR #13).

## Log

See [log.md](log.md).

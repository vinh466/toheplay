# M0 — Walking skeleton

## Goal

The thinnest working slice that crosses every boundary of ADR-0002:

1. A Discover page for one game.
2. `/play` loads that game from `games.` in a sandboxed iframe.
3. The game completes the handshake and calls `save()` while offline.
4. The save reaches the API and PostgreSQL as a device profile once the network is back.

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
  - the Site app with one page;
  - the identity spec, and device profiles only;
  - Dockerfiles and the chart.
- **Out:**
  - accounts, OAuth, TOTP;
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
| [K5a](packets/k5a-play-hub.md) | Play hub: `/play/<id>` SPA, sandboxed game host with origin checks, the `MessagePort` session (Q-023), saves on the device first (Dexie) | `apps/play/`, `packages/game-sdk` | T2 (H1, H5, H9, H10: T3) | K4, K10, K11; Q-024 answered before its build starts (owner, 2026-12-07, [P1 log](../p1-product-reframe/log.md)) | blocked (Q-024, owner); T3 points H1, H5, H9, H10 accepted 2026-12-13 |
| [K5b](packets/k5b-play-sync.md) | Play sync: device profile, save push and pull (pull ≤ 2.5 s, never overwrite unpushed), the automated offline-save end-to-end test in CI | `apps/play/` | T2 | K5a, K8, K11 | not started |
| K5c | Offline game files and PWA install, built the way Q-024 decides | `apps/play/`, games host | T2 | K5a, Q-024 | not started |
| [K6](packets/k6-site-app.md) | Site app: one game page, metadata check at build, JS budget measurement (former S4) | `apps/site/` | T2 | K1, K4 (manifest) | not started (accepted 2026-12-07) |
| [K10](packets/k10-conformance.md) | Minimal conformance: `games/hello` under Playwright with the production CSP; handshake ≤ 10 s; no outside requests | `packages/game-kit/` | T2 (C5: T3) | K4 | done (2026-12-13, PR #16) |
| K9 | Delivery: Dockerfiles (`api`, `web`, `games`), Helm chart; CI builds the images, runs `helm lint`/`template`, installs the chart on a throwaway k3d cluster, runs the migration Job, gets `200` from `/api/health/ready` and runs K5b's end-to-end test against it. Fits prod's Postgres budget: connection limit 10, one API replica with `strategy: Recreate`, `TOHE_KNOWN_GAMES` set (K11) | `deploy/`, `.github/workflows/` | T2 | K3, K5b, K6 | not started |

## Done when

- From a clean clone on Node 26:
  - `pnpm install --frozen-lockfile` and `pnpm verify` pass;
  - `pnpm dev` with the Compose stack plays `games/hello` from the Site page through `/play`;
  - a save made offline reaches Postgres after reconnecting.
- The last point is also an automated browser test in CI (K5b): open `/play/hello`, go offline, save, reconnect, and
  find the save in Postgres. A manual run alone does not count.
- CI is green: verify, conformance, image builds, chart lint, and the chart installed on a throwaway k3d cluster with
  the migration Job run, `/api/health/ready` at `200` and the end-to-end test passing against it (K9).
- The JS budget for the Site page and for `/play` is measured and logged.
- Offline game files (K5c) are not part of M0's proof: M0 loads the game online, then saves offline (PR #13).

## Log

See [log.md](log.md).

# Packet K9c: First-level game hosts and prefixed schemas

- **Milestone:** M0 follow-up, before the first deploy to prod.
- **Tier:** T3 points decided: [ADR-0010](../../../decisions/0010-first-level-game-hosts.md) (the game origin's shape,
  `MAX_ID_LENGTH`) and [ADR-0011](../../../decisions/0011-schemas-under-one-prefix.md) (schema names), both on the
  owner's words of 2026-12-14. This packet builds them and decides nothing else of T3.
- **Worker:** `builder`, effort high (origins, CSP, routing and the database across many files; nothing may be left
  on the old names).
- **Depends on:** K9b merged (PR #29).

## Goal

Every game is served from `https://game-<id>.<players' host>`, and every schema the rebuild creates is `tohe_<name>`,
everywhere: code, tests, dev stack, images, chart, cluster check, docs. After it, `grep` finds neither `.games.` as a
host nor an unprefixed schema of the rebuild, except in history (ADR-0008, logs, packets already done, research).

## Read first

`AGENTS.md`, `docs/lessons.md`, ADR-0008, ADR-0010, ADR-0011, Game Contract §3 and §6, `docs/architecture/overview.md`,
`play.md`, `identity.md`, `contracts/save-sync.md`, `docs/guides/development.md`, `apps/api/src/modules/README.md`,
packets K9a and K9b.

## Decisions

Proposed by the master (2026-12-14), within ADR-0010 and ADR-0011.

| # | Point | Proposal |
| --- | --- | --- |
| C1 | The origin | `apps/play/src/origins.ts`: `https://game-${id}.${page.host}`. `VITE_TOHE_GAME_ORIGINS` still overrides it. |
| C2 | The games server | `gameIdFromHost` in `packages/game-kit/src/server.ts` reads `game-<id>.<rest>`; any other host is `404` (the health path stays as K9a made it). Tests for the new shape and for the old shape refused. |
| C3 | Ids | `MAX_ID_LENGTH` = 58 in `packages/contract`; regenerate the checked-in JSON Schema with the repository's script; a test that a 59-character id is refused and that `game-` plus the longest id is a valid DNS label. |
| C4 | Dev | `deploy/compose/Caddyfile`: the games site becomes `*.toheplay.localhost`, beside the exact `toheplay.localhost`. The development guide's table and examples follow. |
| C5 | The `web` image | `frame-src` lists exact origins from an environment variable the image reads at start (`TOHE_GAME_ORIGINS`, space-separated, e.g. `https://game-hello.toheplay.io.vn`); Caddy refuses to start without it. No `{host}` placeholder remains in a header. |
| C6 | The chart | A helper turns `knownGames` (ids, optionally `:saveBytes`) into hosts `game-<id>.<playersHost>`. The games Ingress names each host, no wildcard; `web` gets `TOHE_GAME_ORIGINS`. README: the DNS record is one proxied wildcard `*.<playersHost>` in Cloudflare (Universal SSL), no certificate to buy. |
| C7 | Cluster and smoke | `deploy/cluster/` (certificate names, values, host-resolver rules: `MAP *.toheplay.localhost:443 ...`), `deploy/smoke.ts` (Host headers, the CSP it expects), `apps/play/e2e` deployed mode. |
| C8 | Schemas | `IDENTITY_SCHEMA` = `tohe_identity`, `SAVES_SCHEMA` = `tohe_saves`, `JOBS_SCHEMA` = `tohe_pgboss`, from one helper in `apps/api/src/platform/` (`schemaName('identity')`) so a new module cannot forget the prefix. Existing migrations edited in place (ADR-0011, decision 3). Every test, E2E assertion, the cluster check's migration query, and the docs that name a table follow. `openapi.json` does not change. |
| C9 | A guard | A test in `apps/api` that lists the schemas a fresh `migrate` creates and asserts each starts with `tohe_`, and that `public` holds no table of ours. |
| C10 | Docs | Contract §3 and §6, overview (Shape, Data and migrations, Components), `play.md`, `identity.md` and `save-sync.md` (table names), `apps/api/src/modules/README.md`, the development guide, the chart README. ADR-0008 gets no edit (accepted ADRs are immutable); ADR-0010 supersedes it in part. |

## Scope

**In:** C1 to C10. **Out:** the infra repository, DNS, secrets, a release tag, any deploy; any other contract,
route or schema change.

## Paths you may change

`apps/**`, `packages/**`, `deploy/**`, `docs/architecture/**`, `docs/guides/development.md`,
`.github/workflows/delivery.yml` (only if a host name moves). Not the lockfile.

## Done when

- `pnpm install --frozen-lockfile`, `pnpm verify` and `npx turbo run typecheck test build --force` pass; the lockfile
  is unchanged (revert `@pnpm/exe` entries).
- `pnpm conformance`, `pnpm e2e` (Chromium), `pnpm smoke` and `pnpm cluster` pass. Paste their tails, the cluster's
  migration query (only `tohe_` schemas) and a `saves` row read from `tohe_saves.saves`.
- `grep -rn "\.games\." apps packages deploy docs/architecture docs/guides` finds no game host of the old shape;
  `grep` finds no unprefixed schema of the rebuild in code, tests or current docs.
- `node scripts/check-docs.ts` passes.

## Constraints

As K9b: never the owner's k3s, kube contexts, `~/.kube/config`, running containers (`tohe-uat-*`), ports 80, 443 or
5432; no `sudo`; nothing pushed. The dev Compose stack: if a `toheplay` project is running, do not touch it; say so.
Do not commit, push or open a PR.

## Report

Files changed; commands with tails; the grep results; deviations; open questions.

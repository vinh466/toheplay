# Packet K8: Device profiles, outbox and jobs

- **Milestone:** M0, the walking skeleton.
- **Tier:** T3 (identity, data schema, two dependencies). The owner decides the points under "Decisions for the
  owner" before any work starts; the owner merges.
- **Worker:** `builder`, effort high (identity, security checks, and the outbox and jobs every later module uses).
- **Depends on:** K3 merged (the API skeleton, the migration runner, the boundary check).

## Goal

The `identity` module with device profiles only, exactly as the accepted [identity spec](../../../architecture/identity.md)
marks **[M0]**. With it come the two platform pieces the spec assumes and K3 left out: a per-module outbox with an
in-process dispatcher, and pg-boss for scheduled jobs. K11 (saves) then plugs into both.

## Read first

- `AGENTS.md`, `docs/guides/development.md` (sections "Local stack" and "API").
- `docs/architecture/identity.md`: §1 (scope: what is [M0]), §2.2, §3.1, §3.3, §3.9 (limiter table), §3.10 (events),
  §3.11 (retired ids, M0 migrations), §4.1 (the flow), §5.1–§5.3 (credential, cookie, CSRF and origin), §6 (client IP,
  device-creation limit), §8 rows TH-08, TH-10, TH-13, TH-15, TH-22, TH-24, TH-31, TH-33, §9, §10 tests T-01 to T-04,
  T-06, T-08, T-11, T-12, T-62, §11 (libraries).
- ADR-0002 rules 1 and 6, ADR-0003, ADR-0004, ADR-0005 (migrations run as a Job), ADR-0006 (pg-boss 12.41).
- `apps/api/src/modules/README.md` and `apps/api/src/platform/` from K3.

## Decisions for the owner

The spec decides the model, the flow and the security rules. These are the points it leaves open.

| # | Point | Proposal | Why |
| --- | --- | --- | --- |
| I1 | API paths | `POST /api/identity/device-profiles` (create, §4.1), `GET /api/identity/device-profiles` (list), `POST /api/identity/device-profiles/{profileId}/delete`. No version prefix: API changes are additive first and show in the checked-in OpenAPI diff | The spec's shapes are illustrative (§4). One path prefix per module keeps the boundary visible. Every state change is a `POST` (§5.3) |
| I2 | Outbox | Each module that emits events has its own `<schema>.outbox` table, written in the same transaction as the change. A platform dispatcher in the API process claims rows with `FOR UPDATE SKIP LOCKED` and calls in-process subscribers. Delivery is at least once, so handlers are idempotent | ADR-0002 rule 1 (events through an outbox; each module owns its schema). The spec assumed K3 provides the outbox (§3.11 `[A]`); K3's packet left it out. No new dependency. One API replica (ADR-0002 rule 6) |
| I3 | Jobs | pg-boss 12.41 (ADR-0006), in its own schema `pgboss`. Its schema is installed only by the `migrate` entry point (K3 A2); the API starts pg-boss without migrating. The first job is the daily identity retention (§4.1, T-06) | The decided tool for jobs. Setting it up once in M0 fixes the shape for `notify`, `telemetry` and later jobs. A plain timer would be replaced later |
| I4 | Configuration | `TOHE_PLAYERS_ORIGIN` (the exact `Origin` the CSRF check expects; dev `https://toheplay.localhost:8443`) and `TOHE_TRUSTED_PROXY_HOPS` (N in §6; dev 1, Caddy). Both are environment values that K9 turns into chart values | §5.3 (origin from configuration, never from `Host`) and §6 (N per host) |
| I5 | Avatars | A closed set of 8 placeholder keys, `avatar-1` to `avatar-8`, validated by the API. The art and the final set come with P1 or the design work `[A]` | §3.3 asks for a closed set and names none |

## Scope

**In:**

1. **Platform** (`apps/api/src/platform/`):
   - `outbox.ts`: the table shape a module copies into its own migrations, a typed `emit(tx, event)`, the dispatcher
     (poll interval and batch size as constants), subscriber registration, and a clean stop on shutdown.
   - `jobs.ts`: pg-boss on the API's database, started and stopped with the server; the `migrate` entry point
     installs or upgrades its schema. Registration of scheduled jobs by modules.
   - `http` additions: the CSRF and origin check of §5.3 as middleware for state-changing routes; the client IP of
     §6; cookie helpers that always set `__Host-`, `Secure`, `Path=/`, `HttpOnly`, `SameSite=Lax` (§5.2).
2. **`apps/api/src/modules/identity/`**, laid out as `modules/README.md` says:
   - migrations creating exactly the M0 set of §3.11, in schema `identity`, plus `identity.outbox` (I2);
   - the device credential (§5.1) and cookie `__Host-tohe_dev` (§5.2);
   - flow §4.1: create (transaction steps, `retired_ids`, the 5-profile cap under a lock, idempotent replay,
     `profile_id_taken`, `device_full`), list, delete (event `identity.profile_deleted`, `retired_ids`);
   - name normalisation and the empty name-filter interface (§3.3); avatars (I5);
   - the device-creation limit (§6, `rate-limiter-flexible`, Postgres store, its table in schema `identity`);
   - the daily retention job (§4.1, I3), emitting events and `retired_ids` rows in one transaction;
   - the public entry `index.ts`: the routes, and one function other modules use to resolve the profile a request
     may act on (`404 not_found` otherwise, §4.1). K11 uses it.
3. **Tests:** every M0 test of §10: T-01, T-02 (including 10 concurrent requests), T-03, T-04, T-06, T-08, T-11, T-12,
   T-62, on Testcontainers. Plus: the dispatcher delivers an event once to a subscriber and again after a crash
   before it marks the row; a job registered by a module runs.
4. **OpenAPI:** `apps/api/openapi.json` regenerated; the routes defined with `@hono/zod-openapi`.
5. **Catalog:** `rate-limiter-flexible` and `pg-boss` 12.41.x, exact versions. Check each on npm and report it.
6. **Docs:** `docs/architecture/overview.md`, a short "Events and jobs" section (I2, I3);
   `docs/architecture/identity.md`, only the §3.11 sentence on the outbox, to point at I2 (it is a living spec);
   `docs/guides/development.md`, the new environment values.

**Out:**

- Accounts, sessions, email codes, OAuth, TOTP, PINs, agent tokens, transfer codes, public IDs (everything not
  [M0]).
- Saves (K11), the Play app (K5), the chart values (K9).
- Any dependency other than the two above. A new one is a stop: report it.

## Paths you may change

`apps/api/**`, `pnpm-workspace.yaml`, `pnpm-lock.yaml` (through pnpm only), `.env.example`,
`docs/architecture/overview.md`, `docs/architecture/identity.md` (§3.11 outbox sentence only),
`docs/guides/development.md`.

## Done when

Run with Node 26, with Docker available:

- `pnpm install --frozen-lockfile` after the change, then `pnpm verify` (integration tests included) pass. Paste the
  tail.
- With the K2 stack up: `pnpm db:migrate` succeeds twice in a row (the second applies nothing); `pnpm dev`; through
  Caddy, a `POST` create with the right `Origin` returns `201` and sets `__Host-tohe_dev`, the same call again returns
  `200`, a call without `Origin` returns `403`, and the list returns the profile. Stop the API and run
  `pnpm stack:reset`.
- The boundary check passes, and no module other than `identity` imports `identity` internals.
- `apps/api/openapi.json` is current.

## Constraints

- Tests use their own throwaway containers. Never touch another Compose project.
- Store no user agent, IP or fingerprint (§3.1). The limiter keys IPs as §6 says and nothing else.
- Never weaken a check. Do not commit, push or open a PR. Do not start file watchers.

## Report

Return: the files changed; the commands run with the tails of their output; the versions resolved; how pg-boss's
schema install was kept out of the API start (I3), with the pg-boss documentation it relies on; every deviation from
this packet or the spec and why; open questions.

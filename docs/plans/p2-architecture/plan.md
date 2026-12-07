# P2 — Architecture and stack

## Goal

Fix the backbone (ADR-0002) and choose the stack area by area, so the walking skeleton can be built with no open
architecture question on its path.

## Scope

- In:
  - ADR-0002 and the stack ADRs below;
  - the spikes S1–S4;
  - `docs/architecture/overview.md`, once ADR-0002 is accepted;
  - Game Contract v2 (`docs/architecture/contracts/`).
- Out:
  - product scope, which is P1;
  - code beyond spikes. A spike's code is thrown away or moved into the skeleton by a packet.

## Inputs

- [Research note: architecture backbone](../../research/2026-12-07-architecture-backbone.md).
- [Research note: identity and auth options](../../research/2026-12-07-auth-options.md).
- P1 answers, where they change the order: Q-006 (MVP), Q-009 (hosting), Q-010 (third-party games).

## ADR queue

Every ADR here is T3, and the owner decided each one.

| ADR | Decision | Outcome |
| --- | --- | --- |
| ADR-0002 | Backbone shape | Accepted: modular monolith, static apps, games as sandboxed guests |
| ADR-0003 | Data access | Accepted: PostgreSQL + Kysely |
| ADR-0004 | Identity | Accepted: our own module; `openid-client`, `jose`, `otplib`, `argon2`, `rate-limiter-flexible`, `node:crypto` |
| ADR-0005 | Environments and delivery | Accepted: Docker Compose for dev; images + Helm chart for k3s, run by the infra team |
| ADR-0006 | Stack baseline (toolchain, front-end, API, jobs, rooms, offline) | Accepted `[A]`: the stack table read as approved with the architecture; `vite-plugin-pwa` replaces Serwist |

## Spikes

| Spike | Question | Outcome |
| --- | --- | --- |
| S1 | In-app browsers | Dropped by the owner (2026-12-07) |
| S2 | Own identity module end to end | Moved into M0: device profiles first; the rest with the identity spec |
| S3 | Deterministic rules in the browser, a Node worker and the kit | Moved into M0 (`packages/rules` packet) |
| S4 | Astro + SPA against React Router framework mode | Became a budget check in M0 (ADR-0006) |

Game Contract v2 also moves to M0: the skeleton defines the minimal protocol it needs (handshake, save, pause). The
full contract follows P1.

## Done when

- ADR-0002 and every ADR in the queue is accepted or rejected. Done.
- `docs/architecture/overview.md` describes the accepted shape. Done.
- The walking skeleton has a plan with packets. Done: [m0-walking-skeleton](../m0-walking-skeleton/plan.md).

## Log

See `log.md`.

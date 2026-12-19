# Packet identity-oidc: Sign-in with Google

- **Milestone:** M1 of the [P3 plan](../plan.md).
- **Tier:** T3, decided by [ADR-0012](../../../decisions/0012-sign-in-with-google.md) (owner, 2026-12-19). The spec
  is [identity](../../../architecture/identity.md), rewritten in the same change as this packet. The points below are
  the master's `[A]` within them.
- **Worker:** the master builds it; a `reviewer` at effort high reads the diff (ADR-0004 guardrail 4).
- **Depends on:** nothing. Changes the lockfile (`openid-client`), so it runs alone.

## Goal

Every profile is bound to one Google account. A device gets a profile only by signing in; the first sign-in of an
account carries an invite and a username. Link codes and owner recovery are gone, and a device can sign out. Locally,
in CI and on the cluster check, a mock provider stands in for Google, so `pnpm dev`, `pnpm e2e` and `pnpm cluster`
work with no Google account.

## Read first

`AGENTS.md`, `docs/lessons.md`, ADR-0004, ADR-0009, ADR-0012, the identity spec, `docs/architecture/play.md`
(Entering), `contracts/save-sync.md` (rule 3), `docs/guides/development.md`, the chart README, packets K8b, K5b, K9b.

## Decisions

| # | Point | Proposal `[A]` |
| --- | --- | --- |
| O1 | Provider config | `TOHE_OIDC_ISSUER`, `TOHE_OIDC_CLIENT_ID`, `TOHE_OIDC_CLIENT_SECRET`, required by `config.ts`. The redirect URI is derived: `<TOHE_PLAYERS_ORIGIN>/play/auth`. An `http://` issuer only when the players' host is `localhost`, `*.localhost` or `127.0.0.1` (spec §4.1). |
| O2 | Routes | `POST /api/identity/sign-in/start`, `POST /api/identity/sign-in/finish`, `POST /api/identity/me/sign-out`. Removed: `/identity/invites/redeem`, `/identity/link-codes`, `/identity/link-codes/redeem`. `checkUsername`, `getMe`, `deleteMe` stay. OpenAPI document and `packages/api-client` regenerated. |
| O3 | The flow's state | The `__Host-tohe_signin` cookie (spec §3.4, §5.2), no table. Cookies are still set only through `platform/http.ts`. |
| O4 | The provider client | One lazily discovered `openid-client` `Configuration`, cached; `allowInsecureRequests` only under O1's loopback rule. A seam (`OidcProvider`) so the code grant can be stubbed in unit tests; integration tests use the real mock. |
| O5 | Migration | Spec §3.6: refuse when `profiles` has rows; add the account columns; drop the replay columns and `link_codes`; delete `link_issue:%`. |
| O6 | The hub | `/play/join`: a "Đăng nhập với Google" button, and an invite (link or typed) that leads to a username, then "Tiếp tục với Google". `/play/auth`: finishes, strips the query, shows outcomes. `/play/me`: the link-code part goes; "Đăng xuất" comes, which sets unpushed saves aside first. The switch warning names the account, not a link code. Placeholder copy, final copy in `play-look`. |
| O7 | Mock provider | `ghcr.io/navikt/mock-oauth2-server:8.1.0` with `interactiveLogin`. Compose service `idp` on `127.0.0.1:${TOHE_IDP_PORT:-7500}`, issuer `http://localhost:7500/tohe`, in `.env.example`. The E2E harness and the API's integration tests start it with Testcontainers. The cluster check runs it in namespace `idp`, and Chromium reaches it through a host-resolver rule and a port-forward. |
| O8 | The chart | Values `identity.oidc.issuer` (default `https://accounts.google.com`), `identity.oidc.clientId` (required), Secret key `identity.oidc.clientSecretSecret` (`oidc-client-secret`). NetworkPolicy: the API may reach the provider, by default any address on TCP 443 outside the cluster's private ranges, set by `networkPolicy.identityProvider`. README: the Google client's setup. |
| O9 | Owner commands | `recover` removed; `signout` deletes devices only. |
| O10 | E2E | `enter()` signs in through the mock's form with a fresh subject; the link-code tests become "a second browser signs in with the same account" and "a device holding C signs in as A: C's save is set aside"; a sign-out test. |

## Scope

**In:** O1 to O10; the identity spec (rewritten with this packet), `play.md` (Entering, routes), the development
guide, the chart README, the overview where it names link codes. **Out:** the prod deploy (packet `prod-cutover`), a
second provider, the final copy and look (`play-look`), the privacy notice.

## Paths you may change

`apps/api/**`, `apps/play/**`, `packages/api-client/**`, `deploy/**`, `scripts/stack.ts`, `.env.example`,
`pnpm-workspace.yaml` (catalog), `pnpm-lock.yaml`, `docs/architecture/**`, `docs/guides/development.md`,
`.github/workflows/**` (only if the mock image must be pulled).

## Done when

- `pnpm verify`, `pnpm e2e` (Chromium and WebKit) and `pnpm cluster` pass; their tails are in the PR.
- Every test of spec §10 marked **(M1)** exists under its name and passes.
- `pnpm stack:up` then `pnpm dev`: the master makes an invite with the owner's command, enters with it through the mock
  login, plays `hello`, signs out, and signs in again; the owner repeats it.
- `grep -rni "link.code\|linkcode\|recover" apps packages deploy` finds nothing but history.
- A `reviewer` at effort high read the diff; findings fixed or answered in the PR.

## Constraints

As K9b and K9c: never the owner's k3s, kube contexts, `~/.kube/config`, running containers, ports 80, 443 or 5432;
no `sudo`. No Google credentials anywhere in the repository; tests never call Google.

## Report

Files changed; commands with tails; deviations from this packet or the spec; open questions.

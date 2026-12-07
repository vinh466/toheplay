---
id: ADR-0004
title: Identity: our own module on widely used primitives
status: accepted
date: 2026-12-07
deciders: owner
supersedes: none
sources:
  - docs/research/2026-12-07-auth-options.md
---

# ADR-0004: Identity: our own module on widely used primitives

## Context

- The identity model (device profiles, accounts owning profiles, link by subject, two step-up levels, two session
  policies, no account discovery) is custom
  ([auth research §1](../research/2026-12-07-auth-options.md#1-the-identity-model-to-carry)).
- Better Auth fits it only partly. It has 27 GitHub advisories, 19 of them in the last 12 months.
- The primitives the Copenhagen Book used (`arctic`, `@oslojs/crypto`, `@oslojs/otp`, `@oslojs/jwt`) are deprecated
  on npm.

## Decision

The owner, 2026-12-07: "chọn module tự viết với stack mà cộng đồng phổ biến".

- **An `identity` module in `apps/api`** owns accounts, device profiles, player profiles, sessions, step-up, OAuth
  links, TOTP, agent tokens and rate limits. Its tables live in its own Postgres schema, accessed with Kysely
  (ADR-0003). No other module reads them.
- **Libraries.** The most downloaded maintained choice for each need, from npm downloads in the week before
  2026-12-07:

| Need | Package | Weekly downloads | Instead of |
| --- | --- | --- | --- |
| OIDC and OAuth 2 clients (Google, GitHub, generic OIDC) | `openid-client` 6.9.1 | 28.5M | `arctic` (deprecated, 1.6M) |
| JWT and JOSE, only where a token must leave the server | `jose` 6.3.0 | 258M | `@oslojs/jwt` (deprecated) |
| TOTP for the console | `otplib` 13.6.0 | 5.8M | `otpauth` (4.6M), `speakeasy` (no release since 2016) |
| Password hashing (Argon2id) | `argon2` 0.45.2 | 3.9M | `@node-rs/argon2` (3.4M); bcrypt, since OWASP ranks Argon2id first `[T]` |
| Rate limits, stored in Postgres | `rate-limiter-flexible` 11.7.1 | 5.5M | hand-written counters |
| Passkeys, when added | `@simplewebauthn/server` 14.1.0 | 14.5M | — |
| Random values, SHA-256, constant-time compare, base64url | `node:crypto`, `Buffer` | built in | `@oslojs/crypto`, `@oslojs/encoding` |

- **Sessions are server-side.**
  - The token is opaque and random; only its SHA-256 hash is stored.
  - Cookies are `HttpOnly`, `Secure` and `SameSite=Lax`, scoped to their own host.
  - JWTs are not used for sessions.
- **Guardrails** (from the auth research note):
  1. **Spec first.** `docs/architecture/identity.md` comes before any identity code. It holds a threat model and an
     OWASP ASVS level 2 checklist for authentication and sessions. The owner reads it (T3).
  2. **Tests prove the rules:**
     - no account discovery (response shape and timing);
     - rate limits and lockouts;
     - linking by subject only;
     - step-up expiry;
     - a device profile keeping its id when it moves into an account.
  3. **Review.** Every identity PR is reviewed by a `reviewer` at effort high, and the owner reads it.
  4. **Smallest first.** Device profiles come in the walking skeleton. Then email-code accounts, then OAuth, then
     the console's TOTP, each in its own PR.

## Consequences

- **Easier:**
  - The model maps 1:1 onto our tables.
  - No framework churn, and no advisories inherited from features we do not use.
  - No extra service.
- **Harder:**
  - We own the security of roughly 2–3k lines (unverified estimate).
  - Upgrades of the primitives above are watched by Renovate or by hand.
- **Fallback.** If spike S2 shows the cost is far above the estimate, Better Auth with the safe settings from the
  research note can sit behind the same `identity` interface. That would need a superseding ADR.

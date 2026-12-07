---
id: RES-2026-12-07-auth-options
title: Identity and auth: Better Auth or a more stable, efficient option?
status: draft
date: 2026-12-07
sources:
  - docs/research/2026-12-07-architecture-backbone.md
  - archive/v1/tohe-PRD.md
  - https://api.github.com/advisories (queried 2026-12-07)
  - https://registry.npmjs.org (queried 2026-12-07)
---

# Identity and auth: Better Auth or a more stable, efficient option?

- **Depth:** R2.
- **Asked for:** owner on PR #2, 2026-12-07: "phần auth có giải pháp ổn định và hiệu quả hơn k, research giúp tôi
  nhé". Feeds the identity ADR in the P2 queue.
- **Method:**
  - One scout assessed Better Auth against the identity model; another compared the alternatives. Both were at
    effort low and searched the web.
  - The master checked versions and npm deprecation flags against the registry, and counted GitHub Security
    Advisories per package through the GitHub advisory API, all on 2026-12-07.
- **Source tags:**
  - **[npm]:** checked against the registry.
  - **[GHSA]:** from the GitHub advisory API.
  - **[V]:** an official page, read by a scout.
  - **[S]:** a secondary source.
  - **[T]:** model knowledge, not re-checked.
  - **[U]:** a scout could not verify it.

## 1. The identity model to carry

From v1 PRD §3 and §6 (L126–139, L319–405). Whether each rule survives is decided in P1.

1. **Device profiles.**
   - Guests with no email, at most 5 per device.
   - Upgraded into an account **keeping their id**, or moved to another device with a 10-minute code.
2. **Accounts.**
   - One verified email; sign-up by 6-digit email code.
   - Optional password, reset and email change.
   - Each account owns 1–5 player profiles.
3. **OAuth.**
   - Google, GitHub or a generic OIDC issuer.
   - Linked **by provider subject only**, never by email.
   - Link and unlink need step-up; the last way in cannot be removed.
4. **Sessions.**
   - Players: 90 days, sliding, checked against a security stamp every 5 minutes.
   - Console and Studio: 12 hours, not sliding, on their own host, with mandatory TOTP.
5. **Step-up.** Level 1 is a PIN; level 2 is a password or an email code. Each lasts 10 minutes.
6. **No account discovery.** The same answer and the same timing either way.
7. **Rate limits.**
   - Per email address, per IP, and a lockout after wrong passwords.
   - Stored in Postgres (C7: one instance, no Redis).
8. **Agent tokens.** Shown once, stored as a hash, scoped, with an expiry; every use audited.

## 2. Facts

### 2.1 Security advisories per package [GHSA]

Counts depend on attack surface, popularity and how much scrutiny a project gets, so they are a signal, not a score.

| Package | Total | Critical | High | Last 12 months | Oldest |
| --- | --- | --- | --- | --- | --- |
| better-auth | 27 | 4 (one is a duplicate) | 16 | 19 | 2024-12-30 |
| next-auth (Auth.js) | 14 | 3 | 4 | 4 | 2021-02-11 |
| zitadel (Go) | 47 | 3 | 26 | 24 | 2022-08-30 |
| keycloak-services (Maven) | ≥ 100 (capped at one page) | ≥ 1 | ≥ 32 | ≥ 67 | — |
| ory/kratos (Go) | 2 | 0 | 1 | 1 | 2024-09-26 |
| @simplewebauthn/server | 1 | 0 | 0 | 1 | 2026-09-04 |
| jose | 3 | 0 | 0 | 0 | 2021-04-19 |
| otpauth | 1 | 0 | 1 | 0 | 2020-09-03 |
| openid-client, arctic, @oslojs/crypto, supertokens-node, @logto/core | 0 | 0 | 0 | 0 | — |

The master classified better-auth's 27 advisories by title:

- **About 15** touch its core or the plugins this model would use:
  - email-OTP pre-account hijacking (GHSA-qq9h-g4jm-xgf3);
  - OAuth auto-link to an unverified email (GHSA-g38m-r43w-p2q7);
  - OAuth state usable as a magic link (GHSA-965c-763c-88jm, critical, 2026-10-27);
  - 2FA bypass through the session cookie cache (GHSA-xg6x-h9c9-2m83, critical);
  - rate-limit bypass by rotating IPv6 addresses (GHSA-p6v2-xcpg-h6xw);
  - stale sessions after deleting a user, including anonymous ones (GHSA-2vg6-77g8-24mp);
  - open redirects and a bypass of `trustedOrigins`.
- **The rest** hit plugins we would not use: oidc-provider, mcp, device authorisation, organisation, the Drizzle
  adapter.

### 2.2 Better Auth against the model

Version 1.7.30, published today, MIT [npm].

| Rule | Verdict | Notes |
| --- | --- | --- |
| 1. Device profiles | **Partial** | The `anonymous` plugin creates a **new** user on upgrade and deletes the guest by default. Data is moved in `onLinkAccount` [V]. Keeping the id needs a custom plugin. |
| 2. Email code, password | Native | `emailOTP`. Unsafe defaults to override: codes stored **plain**, OTP sign-up on [V]. |
| 3. OAuth by subject | Mostly native | `accountLinking.disableImplicitLinking`; the last account cannot be unlinked. Step-up before link/unlink is custom [V]. |
| 4. Two session policies | **Partial** | Session settings are per instance, so two instances or custom hooks [V]. A revoked session lives until `cookieCache.maxAge` [V]. |
| 5. Step-up L1/L2 | **Custom** | Only one `freshAge`, counted from the session's creation; no PIN [V]. |
| 6. TOTP for the console only | TOTP native; "console only" custom | `twoFactor` plugin [V]. |
| 7. No discovery | **Not documented** | Padding equal responses and timing is ours [U]. |
| 8. Rate limits in Postgres | **Partial** | `storage: "database"`, keyed by IP; per-email keys and password lockout are not documented [V/U]. |
| Agent tokens | Partial | `apiKey` plugin. Hashing, min/max expiry and audit are not stated [V]. |
| Kysely | **Native** | Its built-in adapter is Kysely. It takes our instance, a non-`public` schema, and generates plain SQL migrations [V]. |

Stability:

- Patches in 1.7.x often say "action required" [V].
- 1.6.x is still patched, and 1.8.0 is in beta [V].
- Funding: YC, plus a $5M seed. It took over Auth.js, and its blog says it is joining Vercel [V].
- No external security audit was found [U].

### 2.3 The "roll your own" primitives changed in 2026

- **Deprecated** [npm deprecation flag, checked 2026-12-07]: `arctic` 3.7.0, `@oslojs/crypto` 1.0.1, `@oslojs/otp`
  1.1.0, `@oslojs/jwt` 0.3.0. The author's post is titled "I am deprecating most of my open-source NPM packages"
  [V] pilcrowonpaper.com/blog/18.
- **Not deprecated:** `@oslojs/encoding` 1.1.0 [npm].
- **The Copenhagen Book** now says it "has been replaced and is no longer maintained" [V]. Its guidance still stands
  but is frozen.
- **Maintained primitives** [npm]:
  - `openid-client` 6.9.1 (2026-11-20) and `jose` 6.3.0 (2026-12-05), both by the same maintainer [T];
  - `otpauth` 9.6.0 (2026-11-02);
  - `@node-rs/argon2` 2.2.2 (2026-10-06);
  - `@simplewebauthn/server` 14.1.0 (2026-11-06);
  - `node:crypto` for random values, hashes and scrypt.

### 2.4 Self-hosted identity providers

All of these run as a second service, with our API as an OIDC client. Versions are from a secondary source [S] unless
marked.

| Server | Licence | Runtime | Native fit | Note |
| --- | --- | --- | --- | --- |
| Keycloak 26.8 | Apache-2.0 | Java, ~0.5–1 GB [U] | Step-up by ACR [U]; no guests [U] | Longest track record; heaviest to run |
| Zitadel v4.20 | **AGPL-3.0** [V] | Go | MFA policies; no guests [U] | |
| Ory Kratos + Hydra v26.2 | Apache-2.0, with enterprise-only parts | Go, two services | AAL1/AAL2 native [U] | Self-service UI must be built |
| Supabase Auth (GoTrue) | MIT [U] | Go | **Anonymous users that convert** [V]; AAL in the JWT [V] | Built around Supabase's JWT and RLS model; standalone use is less documented |
| SuperTokens | Apache-2.0 | Java core + `supertokens-node` 24.1.0 [npm] | Email OTP and MFA recipes | Still a second process |
| Logto | MPL-2.0 [S] | Node | Partial | |
| Authentik | MIT + enterprise | Python, server + worker | Poor (workforce SSO) | |
| OpenAuth 0.4.3 | MIT | TS | Poor | Beta; no release since 2025-03-04 [npm] |

Managed services (Clerk, Auth0, WorkOS, Stytch, Firebase Auth) keep user data on the vendor's servers and mostly
need the vendor's script in the browser. They conflict with v1 principles: "no third-party scripts", and data stays
on our server.

## 3. Options

| Option | Stable? | Efficient? | Fit | Cost |
| --- | --- | --- | --- | --- |
| **A. Own `identity` module on maintained primitives** | Few moving parts. Every dependency is small, maintained, with zero or few advisories. No framework churn. | No extra runtime; one DB lookup per session check, or a short in-process cache | **Exact**: the model maps onto our own tables | About 2–3k lines plus tests [U estimate]. We own the security: it needs a threat model, a test suite and a review. |
| B. Better Auth + custom plugins | Large surface. 19 advisories in 12 months. "Action required" patches. Ownership is changing. | Low effort for email OTP, OAuth and TOTP | Partial: guest id, step-up, two session policies, discovery timing and rate keys are all custom code on its plugin API | Less code at first; then ongoing upgrade work, and our custom parts are coupled to its internals |
| C. A self-hosted IdP (Kratos, GoTrue, Keycloak) | Mature servers | A second service, schema and upgrade track; Keycloak needs the most RAM | Partial: profiles, PIN step-up and guest-id rules are still glue | Higher ops cost for one owner; contradicts "one instance" in spirit |
| D. Managed SaaS | High | High | Conflicts with privacy principles | Ruled out |

## Recommendation

**Option A: our own `identity` module on maintained primitives.** Master's judgement, medium-high confidence.

### Why

- It is the most **stable** in the sense that matters for a long-lived product: no framework whose churn and
  advisories we inherit.
- It is the most **efficient**: no extra process, and no custom code fighting a library's model.
- v1 also built its identity on its own (on .NET), and the model is the part P1 is most likely to keep.

### Building blocks

| Need | Package |
| --- | --- |
| OIDC (Google, generic issuers) | `openid-client` |
| GitHub, which is OAuth 2 only | `openid-client`'s plain OAuth flow [T], or a small hand-written flow |
| JWT, only where a token must leave the server | `jose` |
| TOTP | `otpauth` |
| Passwords | `@node-rs/argon2` |
| Random values and hashes | `node:crypto` |
| Passkeys, later | `@simplewebauthn/server` |
| Base64 and hex | `@oslojs/encoding`, until Node's built-ins land |

Do not use `arctic`, `@oslojs/crypto`, `@oslojs/otp` or `@oslojs/jwt`: all are deprecated.

### Guardrails

These make option A safe to build mainly with agents:

1. **Spec before code.**
   - `docs/architecture/identity.md` with a threat model (STRIDE level) and an OWASP ASVS level 2 checklist for
     authentication and sessions `[T]`.
   - It is a T3 change: the owner reads it before any code.
2. **Server-side sessions only.**
   - Opaque random tokens; only a SHA-256 hash is stored.
   - `HttpOnly`, `Secure`, `SameSite=Lax` cookies scoped to their host.
   - The security stamp is checked within 5 minutes.
3. **Tests that prove the rules.**
   - Enumeration: response shape and timing.
   - Rate limits and lockouts.
   - Linking by subject.
   - Step-up expiry.
   - A device profile keeps its id on upgrade.
4. **Review.** Every identity change gets a `reviewer` at effort high, plus the owner's read.
5. **Smallest first.** The walking skeleton needs only device profiles. Email-code accounts come next, then OAuth,
   then the console's TOTP. Each lands as its own PR.

### Spike S2, redefined

A one-day proof of option A:
- device profile → email-code account, keeping the id;
- session rotation and the security stamp;
- enumeration-safe responses, measured.

It also checks how `openid-client` handles GitHub. If it shows the cost is far above the estimate, fall back to
option B with the safe settings from §2.2, behind the same `identity` interface.

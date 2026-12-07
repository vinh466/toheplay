# Packet K7: Identity spec

- **Milestone:** M0, the walking skeleton.
- **Tier:** T3. The owner reads the spec before any identity code (ADR-0004, guardrail 1).
- **Worker:** `builder`, effort high (security).

## Goal

Write `docs/architecture/identity.md`, the spec the `identity` module will be built and tested against. M0 implements
only device profiles, but the spec covers the whole model, so the data model does not have to be redone later.

## Read first

- `AGENTS.md` and ADR-0001 (doc rules: front-matter, facts and assumptions marked, IDs).
- ADR-0004 (`docs/decisions/0004-identity-own-module.md`): the decision, libraries and guardrails.
- `docs/research/2026-12-07-auth-options.md`, §1 (the model) and §2.2 (pitfalls seen in Better Auth's advisories;
  design against each).
- `archive/v1/tohe-PRD.md`:
  - §3 (actors and identity levels, L113–139);
  - §6 (accounts, profiles, family, sessions, step-up, limits, privacy, L315–405);
  - §7 (entries, L407–430);
  - §12 (agents, L664–677);
  - §13 (console sign-in, L679–702).
- `docs/architecture/overview.md` and ADR-0002, ADR-0003, ADR-0005.

## Scope

**In:** one file, `docs/architecture/identity.md`, with front-matter `id: ARCH-identity`, `status: proposed`,
`date: 2026-12-07`, and `sources`. Sections:

1. **Scope and status.**
   - The model is taken from v1 and is subject to P1. Mark which parts M0 builds (device profiles only).
   - Mark every rule `[v1]`, with its PRD line, or `[new]`.
2. **Concepts.**
   - Device profile, account, player profile, public ID (12 digits with a check digit: specify the algorithm).
   - Identity levels `any` < `named` < `account`.
   - Child profiles, as an open item.
3. **Data model.**
   - Tables in the `identity` Postgres schema: columns, types, keys, indexes, uniqueness, retention.
   - Only hashes are stored for tokens, codes and PINs.
   - The device profile's id survives the move into an account. Specify how (same row, re-owned), and how a merged
     id stays as an alias.
4. **Flows**, each as numbered steps with request and response shapes (not final API paths):
   - create and use a device profile;
   - transfer code (10 min);
   - sign-up and sign-in by email code;
   - optional password, reset, email change;
   - moving a device profile into an account;
   - OAuth link and sign-in by subject (Google, GitHub, generic OIDC through `openid-client`);
   - unlink, where the last way in cannot be removed;
   - step-up L1 (PIN) and L2 (password or email code), 10 minutes each;
   - sessions: players 90 days sliding; console and Studio 12 hours, not sliding, TOTP through `otplib`;
   - security stamp re-check within 5 minutes, and revoke all;
   - agent tokens: shown once, hashed, scoped, 1–90 days, audited;
   - account deletion: 7 days, then an admin confirms.
5. **Sessions and cookies.**
   - Token format: random bytes from `node:crypto`; storage is the SHA-256 hash.
   - Cookie name, attributes and host per surface.
   - Rotation on privilege change, CSRF approach, idle and absolute expiry.
6. **Rate limits and lockouts.** The v1 table (PRD L383–393) mapped to `rate-limiter-flexible` keys on Postgres, and
   what happens when a limit is hit.
7. **No account discovery.** The exact responses, and how timing is equalised: do the same work, don't await the
   email send.
8. **Threat model (STRIDE).** One row per threat: asset, threat, mitigation, test. It must include every class from
   the auth research §2.1:
   - pre-account hijacking through email code;
   - auto-link by unverified email;
   - OAuth `state` misuse and PKCE;
   - 2FA bypass through cached sessions;
   - IPv6 rotation against rate limits;
   - stale sessions after deletion;
   - open redirects.
9. **OWASP ASVS checklist.** Find the current ASVS version on the web (owasp.org) and cite it. Map each level-2
   requirement in the authentication and session-management chapters to: met by design / test name / not
   applicable (with why).
10. **Test plan.** The tests that prove each rule. Unit or integration (Testcontainers Postgres), and the name each
    test will get.
11. **Libraries**, exactly as in ADR-0004, with what each is used for. Nothing else.
12. **Open questions.** Anything P1 must decide (children, communities, registration modes, proof of work). Add
    each one to `docs/questions.md` as a new `Q-NNN` entry, following the existing format.

**Out:** code, API paths and OpenAPI, other modules' specs, and changes to ADRs.

## Paths you may change

- `docs/architecture/identity.md` (new).
- `docs/questions.md`: append new questions only.

## Done when

- `node scripts/check-docs.ts` passes. Run it with Node ≥ 23.6; the machine default Node 24 is fine for this
  script.
- Every rule is marked `[v1]` (with its PRD line) or `[new]`. Every web fact has a URL.
- Every threat in §8 has a mitigation and a named test in §10.

## Constraints

- Facts carry a source, assumptions are marked `[A]`, and nothing is invented as a business rule. When v1 is unclear,
  write an open question instead.
- English only. The file stays readable: prefer tables and numbered steps to prose.
- Do not commit, push or open a PR.

## Report

Return:
- a summary of the spec in at most 15 lines;
- the new `Q-` IDs;
- every place you departed from v1, and why;
- anything you could not verify.

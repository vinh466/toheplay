---
id: ADR-0012
title: Sign-in with an external OpenID Connect provider, Google at MVP; link codes and passkeys go
status: accepted
date: 2026-12-19
deciders: owner
supersedes: ADR-0009 in part (decision 5, link codes; decision 6, passkeys as the optional account and "no OAuth"; decision 7's ways to switch; the line "OAuth" in decision 8; the recovery consequence; its vision lines on passkeys); ADR-0004 in part (guardrail 5's order: OIDC now comes first and alone)
sources:
  - docs/decisions/0009-private-app-for-friends.md
  - docs/decisions/0004-identity-own-module.md
  - docs/research/2026-12-07-auth-options.md
  - docs/architecture/identity.md
  - docs/plans/p3-mvp/log.md
  - https://github.com/navikt/mock-oauth2-server (README, release 8.1.0 of 2026-12-14, read 2026-12-19)
---

# ADR-0012: Sign-in with an external OpenID Connect provider, Google at MVP; link codes and passkeys go

## Context

- The owner, 2026-12-19, in chat, word for word, each with an English gloss:
  - "tôi muốn toheplay sẽ phụ thuộc vào OIDC/Oauth bên ngoài luôn, chúng ta sẽ bắt buộc thiết lâp ít nhât 1 cái để
    hoạt động (research cho tôi biết ở local ta giải quyết lamfm sao để phục vụ test nhé, mong muốn đơn giản thôi,
    scope chũng ta cũng k quá chuyên nghiêp j đâu haha )" (I want toheplay to depend on an external OIDC/OAuth
    provider; at least one must be set up for it to work; find out how we handle it locally for tests, kept simple;
    our scope is not that professional);
  - on the master's proposal (invite code plus OIDC, the username stays, only `iss` and `sub` stored as a MAC, scope
    `openid` only, link codes and passkeys dropped, a mock provider for local work): "ok theo đề xuất của bạn hết, dùng
    Google, tiến hành đi" (ok, all as you propose; use Google; go ahead) and "MVP chỉ cần Google" (the MVP needs only
    Google).
- [ADR-0009](0009-private-app-for-friends.md) (2026-12-13) chose the opposite: no OAuth, an optional passkey as the
  account, link codes to add a device, and owner recovery codes. It named this option (its option 3) and left it for
  a new ADR. Packet K8b built link codes and owner recovery; passkeys were never built.
- [ADR-0004](0004-identity-own-module.md) already lists `openid-client` (6.9.1, 2026-11-20, MIT, by the maintainer of
  `jose`) for OIDC clients; the [auth research note](../research/2026-12-07-auth-options.md) found no advisory on it.
- ADR-0009 closed public pages "vì luật dữ liệu" (because of the data law). A provider's account id is personal data,
  and Google's `sub` is one id across every app the person uses `[T]`.
- A local provider for dev and tests (R1, 2026-12-19): `ghcr.io/navikt/mock-oauth2-server` 8.1.0 (MIT) answers
  discovery, authorize, token and JWKS for any issuer path and any client id, with no configuration. With
  `interactiveLogin` it shows a form where any subject can be typed, and redirects back with a code. Checked by
  running it on 2026-12-19 [V].

## Options

1. **Keep ADR-0009** (link codes, passkeys later). No outside dependency; more of our own code (codes, recovery,
   WebAuthn later), and a person who loses their device needs the owner.
2. **An external OIDC provider for every profile, invites kept** (chosen). Signing in on any device brings the
   profile back; link codes, recovery codes and passkeys go. Depends on the provider for entry.
3. **An external provider with an allowlist of e-mail addresses instead of invites.** Needs the `email` scope and
   stores e-mail addresses: more personal data, against ADR-0009's reason.
4. **A self-hosted identity provider** (Keycloak, Zitadel, …). A second service to run (research note, option C).

## Decision

Option 2, decided by the owner on 2026-12-19. Details the master added, not put to the owner, are marked `[A]`.

1. **Sign-in is required, through one external OpenID Connect provider.** Google at MVP. The API is configured with
   one provider (issuer, client id, client secret) and refuses to start without it. More providers, or a plain OAuth 2
   one (GitHub has no OIDC), come only through a new ADR `[A]`.
2. **Invite codes stay the only way to create a profile** (ADR-0009 §4 unchanged). The first sign-in of an account
   that holds no profile needs a live invite and a free username; it creates the profile bound to that account. An
   account that holds a profile signs in on any device without an invite. An account without a profile and without an
   invite is refused.
3. **One account, one profile, one username** (ADR-0009 §2 unchanged). The username stays the only identity shown in
   the app. A profile is bound to exactly one account, and an account to at most one profile.
4. **What is stored of the account.** Only an HMAC of the issuer and the subject, under the identity code key, never
   the plain `sub`. Scope `openid` only: no e-mail, name or picture is asked for or stored. Tokens are used once to
   read the subject and dropped `[A]`.
5. **Removed:** link codes (device and owner), the owner's `recover`, the redemption nonce and replay (a lost answer
   is a second sign-in), and passkeys (REQ-IDENTITY-010).
6. **A device leaves a profile** by signing out (new), by signing in as another account (a switch, ADR-0009 §7 with
   its saves set aside), or when the profile is deleted. The owner's `signout <username>` stays for a lost device.
7. **The flow** `[A]`: authorization code with PKCE, `state` and `nonce`, kept in a short `__Host-` cookie. The
   provider redirects to a Play hub route; the hub sends the result to the API by a same-origin `POST`, so the rule
   "every state change is a `POST` with the players' `Origin`" holds with no exception.
8. **Local dev and tests use the mock provider** (`ghcr.io/navikt/mock-oauth2-server`, pinned) in the Compose stack,
   the E2E harness and the cluster check; never in the chart. The API accepts an `http://` issuer only when the
   players' host is a loopback name (`localhost`, `*.localhost`, `127.0.0.1`), which prod can never be `[A]`.

## Consequences

- **Easier.**
  - A lost or new device: sign in, and the profile is there. No owner step, no code to type.
  - Less of our own security code: link codes, recovery codes and their limits go, and passkeys are never built.
  - ASVS V7.4.4 (a visible logout) is met by sign-out.
- **Harder.**
  - **Entry depends on the provider.** When Google is down or blocks the client, no device can enter. Devices that
    already hold a profile play and sync on, offline-first as before.
  - Every player needs a Google account. Google learns when a player signs in to Tò He.
  - **The code key now guards every account binding.** Losing `TOHE_IDENTITY_CODE_KEY` means no profile can be signed
    in again; it must be kept, outside the cluster too (Infisical). A rotation re-computes a profile's MAC at its next
    sign-in `[A]`.
  - The owner registers an OAuth client with Google and keeps its secret (the prod runbook).
- **What changes elsewhere:**
  - the identity spec (`docs/architecture/identity.md`) and `REQ-IDENTITY-*`: link codes and passkeys out, sign-in
    and sign-out in;
  - packet `identity-oidc` (P3 plan, M1) rebuilds the module, the hub's entry flow, the E2E suite, the dev stack, the
    chart and the cluster check;
  - the vision (`docs/product/vision.md`): who it is for, the player's loop and principle 1 name the Google sign-in in
    the one-time entry, and the passkey lines go;
  - the glossary: *link code* and *passkey* go, *sign-in* and *account* come;
  - the privacy notice will name the account MAC and the provider;
  - `questions.md`: Q-019 stays resolved (an unknown account never creates a profile without an invite).

---
id: ARCH-identity
title: Identity: model, flows, sessions and threat model
status: accepted
date: 2026-12-19
sources:
  - docs/decisions/0012-sign-in-with-google.md
  - docs/decisions/0009-private-app-for-friends.md
  - docs/decisions/0008-one-origin-per-game.md
  - docs/decisions/0004-identity-own-module.md
  - docs/decisions/0011-schemas-under-one-prefix.md
  - docs/research/2026-12-07-auth-options.md
  - docs/architecture/overview.md
  - archive/v1/tohe-PRD.md
  - https://asvs.owasp.org/ (OWASP ASVS 5.0.0, read 2026-12-07)
  - https://github.com/OWASP/ASVS/raw/v5.0.0/5.0/docs_en/OWASP_Application_Security_Verification_Standard_5.0.0_en.csv
  - https://openid.net/specs/openid-connect-core-1_0.html (read 2026-12-19)
  - https://github.com/panva/openid-client (v6 README, read 2026-12-19)
  - https://github.com/navikt/mock-oauth2-server (README, 8.1.0, read and run 2026-12-19)
---

# Identity: model, flows, sessions and threat model

The model follows [ADR-0009](../decisions/0009-private-app-for-friends.md) (a private app for friends: invites, one
username per person), with sign-in through an external OpenID Connect provider by
[ADR-0012](../decisions/0012-sign-in-with-google.md) (accepted 2026-12-19), which removed link codes, owner recovery
codes and passkeys.

The spec the `identity` module in `apps/api` is built and tested against
([ADR-0004](../decisions/0004-identity-own-module.md)). It describes the target. Status and order live in
[the P3 plan](../plans/p3-mvp/plan.md), never here.

## 1. Scope and tags

- **The model.** Tò He is a private app for a group of friends. One person has one profile with one username, bound to
  one Google account. A device holds one profile at a time and gets it by signing in with that account. Only the
  owner lets new people in, with invite codes: the first sign-in of an account carries one (ADR-0009, ADR-0012).
- **Who builds what.**
  - Packet [K8](../plans/m0-walking-skeleton/packets/k8-device-profiles.md) built devices, the device cookie, the CSRF
    and origin checks, the outbox event, retired ids and the save-push limit.
  - Packet [K8b](../plans/m0-walking-skeleton/packets/k8b-identity-private.md) built usernames, invite codes, the
    switch and the owner's commands.
  - Packet [identity-oidc](../plans/p3-mvp/packets/identity-oidc.md) adds sign-in and sign-out and removes link codes
    and the redemption replay.

| Tag | Meaning |
| --- | --- |
| **(K8)** | Built by packet K8, kept as this spec says |
| **(K8b)** | Built by packet K8b, kept as this spec says |
| **(M1)** | Added or changed by packet `identity-oidc` |
| `[ADR-0009 §N]`, `[ADR-0012 §N]` | Rule decided by that ADR, decision N |
| `[v1 Lnnn]` | Rule taken from the v1 PRD, `archive/v1/tohe-PRD.md`, line nnn |
| `[new]` | Mechanics added by this spec, not in an ADR or v1 |
| `[A]` | Assumption: a value or choice nobody decided yet. The owner may change it |
| `[V]` | Fact read on an official web page or file, URL in the front-matter or inline |
| `[T]` | Model knowledge, not re-checked |
| `[U]` | Not verified; the first packet that relies on it checks it |

Table and column layouts, request and response shapes, and the untagged steps of a flow are the `[new]` mechanics of
the tagged rule they serve.

## 2. Concepts

### 2.1 Actors and objects

| Concept | Definition | Rules |
| --- | --- | --- |
| **Profile** | One person. A username, an avatar, a UUID key, one bound account. Saves belong to the profile [v1 L128] | One per person, created only by a first sign-in with an invite code [ADR-0009 §4, ADR-0012 §2]. Deleted after 90 days unused [v1 L392] |
| **Username** | The person's only identity shown in the app | §2.2 |
| **Account** **(M1)** | An account at the provider (Google at MVP), known to us only as a MAC of its issuer and subject (§3) | Bound to at most one profile; a profile has exactly one [ADR-0012 §3] |
| **Provider** **(M1)** | The one OpenID Connect provider the API is configured with | Required: the API does not start without it [ADR-0012 §1] |
| **Device** **(K8)** | One browser or installed app, known by a random credential in a cookie (§5.2) | Holds exactly one profile [ADR-0009 §3]. Deleted after 90 days unseen [v1 L392]. Stores no user agent, IP or fingerprint [v1 L709] |
| **Invite code** **(K8b)** | A code that lets in one new person, or as many as it was made for | Issued by the owner and by players the owner allows [ADR-0022]; 1 to 20 uses, 7 days `[A]` [ADR-0009 §4, ADR-0025] |
| **Owner** | The person who runs Tò He | Acts through commands with database access (§4.6), a console later `[A]`. Staff and Studio identities: Q-016 |

- A profile may be held by several devices at once: a person's phone and laptop `[A]`. Signing in on a device adds
  it; it never removes the profile from another device.
- Every request that plays or saves needs a profile. There is no anonymous play: a device without a profile sees only
  the entry flow (§4.1), which needs the network and the provider once [ADR-0009 §3, ADR-0012].
- The telemetry device id [v1 L713], if it ever exists, is a different thing from the device credential and is not
  `identity`'s.

### 2.2 Usernames

- 3 to 20 characters from `a-z`, `0-9`, `_` and `.`, stored in lower case, unique [ADR-0009 §2].
- **Input** [new]: the server trims white space, checks the raw input against `^[A-Za-z0-9_.]{3,20}$`, then lower-cases
  it. The ASCII check comes first, so a non-ASCII letter that lower-cases to ASCII (the Kelvin sign, U+212A, becomes
  `k`) is refused, not folded.
- Stored with a CHECK `username ~ '^[a-z0-9_.]{3,20}$'` and a unique index.
- It cannot be renamed at MVP `[A]` [ADR-0009 §2].
- No word filter: the owner knows every player and can delete a profile `[A]`.
- A deleted profile frees its username at once `[A]`; someone else may take it later with a new invite
  [ADR-0009, Consequences]. The account of the deleted profile is free too, and needs a new invite to come back.

### 2.3 Ways in

ASVS V6.1.3 and V6.3.4 ask for every authentication pathway to be listed [V]. These are all of them.

| Way in | Surface | Proves | Section |
| --- | --- | --- | --- |
| Device credential **(K8)** | Players' host | Possession of the device cookie | §5 |
| Sign-in **(M1)** | Players' host, through the provider | Control of the account bound to the profile, as the provider attests in a signed ID token | §4.1 |
| Sign-in with an invite **(M1)** | Players' host, through the provider | As above, for an account bound to nothing, plus possession of a code the owner gave; creates a new profile | §4.1 |
| Owner command **(K8b)** | None: a process with database access | Access to the database and the code key | §4.6 |

The strength of a sign-in is the provider's: Google's own factors protect the account `[T]`. Tò He adds no second
factor (§9.1, 6.3.3).

## 3. Data model

All tables live in the Postgres schema `tohe_identity` (ADR-0011: every schema of the rebuild is `tohe_<name>`),
accessed with Kysely (ADR-0003). No other module reads them (ADR-0002, rule 1). Other modules learn about changes
through outbox events (§3.7). `now()` in this spec is the API's clock, passed to SQL as a parameter, so tests can move
it (K8b). Every stamp and every comparison uses that one clock, which is safe with one API replica (ADR-0002); several
replicas would shift expiry by their clock skew `[A]`. The ID token's own times are checked by `openid-client` against
the system clock (§4.1).

**Secrets at rest** [new]. Only derived values are stored:

| Secret | Entropy | Stored as | Why |
| --- | --- | --- | --- |
| Device credential | 256 bits, `crypto.randomBytes(32)` | SHA-256, `bytea` (32 bytes) | Far above the 112 bits ASVS V6.5.2 asks of a plain hash of lookup secrets, applied by analogy [V] |
| Invite code | 100 bits (20 Crockford base32 characters) | HMAC-SHA-256 under the code key, over the length-prefixed fields (`"invite"`, code) | The MAC must be computable from the code alone to be looked up; a database dump alone yields nothing |
| Account **(M1)** | Not a secret, but personal data: Google's `sub` is one id across every app [T] | HMAC-SHA-256 under the code key, over (`"account"`, issuer, subject) | A dump alone cannot be joined to a Google account [ADR-0012 §4] |

- **Length prefix**: every MAC input is a sequence of fields, each written as a 4-byte big-endian length then its
  UTF-8 bytes, so no two different field lists produce the same input.
- **The code key** `TOHE_IDENTITY_CODE_KEY`: 32 random bytes, base64url, from a Kubernetes Secret by reference
  (ADR-0005), never in the database. Every MAC row carries `key_id smallint`; there is one key, id 1 `[A]`. A rotation
  adds a second live key, and a lookup then matches the MAC under each live key (`... = ANY($macs)`); a profile found
  under an old key gets its MAC recomputed under the newest key in the sign-in's transaction `[A]`.
- **Losing the code key** loses every account binding: no profile can be signed in again [ADR-0012, Consequences]. The
  key is kept outside the cluster too (the prod runbook).
- Lookups by a hash or MAC use a unique index; the comparison happens in the index, so its timing reveals nothing
  about the secret.

### 3.1 `devices`

| Column | Type | Notes |
| --- | --- | --- |
| `id` | `uuid` PK | `crypto.randomUUID()` **(K8)** |
| `credential_hash` | `bytea` NOT NULL UNIQUE | SHA-256 of the device credential (§5.1) **(K8)** |
| `profile_id` | `uuid` NOT NULL FK → `profiles` ON DELETE CASCADE | The one profile the device holds **(K8b)** |
| `created_at`, `last_seen_at` | `timestamptz` NOT NULL | `last_seen_at` updated at most once per 24 h **(K8)** |

- Indexes: `(last_seen_at)` for retention **(K8)**; `(profile_id)` **(K8b)**.
- **A device row never exists without a profile** **(K8b)**. It is created in the transaction of the sign-in that
  gives it its profile, and it is deleted with its profile or by a sign-out. So there is no "empty device" state.
- Retention: deleted when `last_seen_at` is older than 90 days [v1 L392]. Its profile stays, and follows its own
  retention (§3.2).

### 3.2 `profiles`

| Column | Type | Notes |
| --- | --- | --- |
| `id` | `uuid` PK | `crypto.randomUUID()` on the server, in the sign-in that creates it; it never changes **(M1)** |
| `username` | `text` NOT NULL UNIQUE | §2.2, CHECK on the pattern **(K8b)** |
| `avatar` | `text` NOT NULL | A key from the closed set `avatar-1` … `avatar-8` (K8 I5) `[A]`; random when the client sends none **(K8)** |
| `account_mac`, `account_key_id` | `bytea` NOT NULL UNIQUE, `smallint` NOT NULL | The bound account (§3) **(M1)** |
| `can_invite` | `boolean` NOT NULL, default `false` | Whether the player may make invites in the hub (§4.7); only the owner's command sets it [ADR-0022] |
| `created_at`, `last_used_at` | `timestamptz` NOT NULL | `last_used_at` updated at most once per 24 h **(K8)** |

- Index: `(last_used_at)` for retention.
- Retention: deleted when unused for 90 days [v1 L392], with its devices, its id retired and its event written (§3.7,
  §4.5). The account binding goes with the row.

### 3.3 `invite_codes` (K8b)

| Column | Type | Notes |
| --- | --- | --- |
| `id` | `uuid` PK | Shown to the owner to list and revoke; not a secret |
| `code_mac`, `key_id` | `bytea` NOT NULL UNIQUE, `smallint` NOT NULL | §3 |
| `label` | `text` NULL | The owner's note, at most 64 characters, shown only by the owner's commands `[A]`; `hub: <username>` for an invite made in the hub (§4.7) |
| `created_at`, `expires_at` | `timestamptz` NOT NULL | `expires_at` = `created_at` + 7 days `[A]` [ADR-0009 §4] |
| `max_uses`, `uses` | `integer` NOT NULL, default 1 and 0 | How many new people it lets in, and how many came; `uses` is never more than `max_uses` [ADR-0025] |
| `consumed_at`, `consumed_profile_id` | `timestamptz`, `uuid` NULL | Set together when it is used up, by the sign-in that creates the last profile with it; no FK, so a deleted profile leaves a bare value |
| `revoked_at` | `timestamptz` NULL | Set by the owner (§4.6) |

- Retention: deleted 30 days after it expired, was used up or was revoked `[A]`.

### 3.4 Sign-in state (M1)

No table. The state of one sign-in (`state`, `nonce`, the PKCE `code_verifier`) lives in the `__Host-tohe_signin`
cookie (§5.2) for at most 10 minutes `[A]`, so starting a sign-in writes nothing to the database and cannot fill it.

### 3.5 `rate_limits` (K8)

The table `rate-limiter-flexible` uses for its Postgres store: `key varchar(255)` PK, `points integer`, `expire
bigint` (epoch milliseconds). Identity's migration creates it with the library's own layout, and the limiters run
with `tableCreated: true`, so the API creates no table on start (rate-limiter-flexible 11.7.1,
`lib/RateLimiterPostgres.js` and `types.d.ts`, read 2026-12-07) [V]. Every limiter of §6 shares it; the key prefix
keeps them apart. No key holds an IP address **(K8b)**.

### 3.6 What M1's migration changes

K8 and K8b's migrations are never edited. Packet `identity-oidc` adds one migration [new]:

1. It **refuses to run** when `tohe_identity.profiles` holds a row, with a message to reset the dev database: an
   existing profile has no account to bind. Prod is installed fresh after M1 (the [P3 plan](../plans/p3-mvp/plan.md),
   M2), so only dev and test databases have rows `[A]`.
2. `profiles`: adds `account_mac` and `account_key_id` with the unique index.
3. `invite_codes`: drops `redeem_nonce_hash` and `consumed_device_id` (the replay is gone).
4. Drops `link_codes`.
5. Deletes the limiter rows of the removed limiter (`link_issue:%`).

### 3.7 Events published

Written to `tohe_identity.outbox` in the transaction of the change (ADR-0002, rule 1; the outbox of
[overview, Events and jobs](overview.md#events-and-jobs)):

| Event | When | Consumers |
| --- | --- | --- |
| `identity.profile_deleted` **(K8)** | A profile was deleted, by the player (§4.5) or by retention. Carries `{profileId}` | Every module holding profile data (`saves`) |

- **No silent deletion**. A foreign-key cascade emits no event, so no profile row is ever removed by a cascade alone:
  every path that deletes profiles first selects their ids, writes their events and `retired_ids` rows, then deletes,
  in one transaction. The cascade from `profiles` to devices only cleans up identity's own rows.

### 3.8 `retired_ids` (K8)

| Column | Type | Notes |
| --- | --- | --- |
| `kind` | `text` NOT NULL | `profile_id` (CHECK) |
| `value` | `text` NOT NULL | The retired id |
| `retired_at` | `timestamptz` NOT NULL | |

- PK `(kind, value)`. Kept forever; a row is a few dozen bytes.
- A profile id that ever existed is never created again: a new profile's id is checked against it in the creating
  transaction **(M1)**, so no other module ever sees a deleted id come back. Usernames and accounts are not retired.

## 4. Flows

Shapes are illustrative (`name {fields}` → `status {fields}`); the paths are in the packet and the checked-in OpenAPI
document. Every state change is a `POST` (§5.3). Every refusal is `{error: "<code>"}`.

**Codes on input** [new]: Crockford base32. The server upper-cases the input, reads `I` and `L` as `1` and `O` as `0`,
strips dashes and spaces, then checks the length (20) before any database read. A wrong length is
`400 {error: "invalid_request"}`, which reveals nothing and takes no rate point.

**Links** `[A]`: an invite is delivered as `https://<players' host>/play/join#invite=<code>`, or as
`/play/<game id>#invite=<code>` to end in that game [ADR-0022]. The code sits in the
fragment, which the browser never sends to a server, so it reaches no edge or API log and no `Referer`. The site (`/`) never handles a code. The hub removes the fragment at once
(`history.replaceState`), and `/play` sets `Referrer-Policy: no-referrer` as a second layer (TH-39).

### 4.1 Sign in and enter

The provider is configured by `TOHE_OIDC_ISSUER`, `TOHE_OIDC_CLIENT_ID` and `TOHE_OIDC_CLIENT_SECRET` **(M1)**
[ADR-0012 §1]. The API refuses to start when one is missing, or when the issuer is not `https://` unless the players'
host is a loopback name (`localhost`, `*.localhost`, `127.0.0.1`), which only dev and tests use [ADR-0012 §8]. The
players' origin itself may be `http://` on `localhost` and `*.localhost` alone [ADR-0020 §5]. The
redirect URI is `<TOHE_PLAYERS_ORIGIN>/play/auth`, registered with the provider. `openid-client` (ADR-0004) reads the
provider's discovery document on the first sign-in and keeps it; when the provider cannot be reached, a sign-in answers
`503 {error: "unavailable"}` and the next one tries again `[A]`. Readiness does not depend on the provider `[A]`.

**On the hub, before the provider** (packet `identity-oidc`):

1. With an invite (from the link), the player picks a username: **check a username**
   `checkUsername {code, username}` → `200 {available: boolean}`. It spends the redemption buckets like a sign-in with
   an invite (step 6), and gives the points back when the code is live. A dead code answers
   `400 {error: "invalid_or_expired"}`. Limit: `username_check:<invite id>` (§6). It reserves nothing. Only someone
   holding a live invite can ask, so only invited people learn which usernames exist (§7) **(K8b)**.
2. The hub keeps the invite code and the username in `sessionStorage` for the round trip `[A]`, then calls **start**.

**Start** `startSignIn {}` → `200 {url}` **(M1)**. The server draws `state`, `nonce` and a PKCE `code_verifier` (32
random bytes each, base64url), sets `__Host-tohe_signin` (§5.2) to them, and answers the provider's authorization URL
with `response_type=code`, `scope=openid` only [ADR-0012 §4], `redirect_uri`, `state`, `nonce`,
`code_challenge` (S256) and `prompt=select_account` `[A]` (so a shared phone can choose the account). The hub sets
`location` to it. Starting again replaces the cookie: only the latest sign-in of a browser can finish `[A]`.

**At the provider**: the person signs in and consents. The provider redirects to `/play/auth?code=…&state=…` (or
`?error=…`, which the hub shows without calling the API, §4.1 step 9).

**Finish** `finishSignIn {query, invite?: {code, username, avatar?}}` **(M1)**. `query` is the redirect's query string
as the hub received it (at most 2048 characters); the hub strips it from its address bar at once (TH-39).

1. The schema refuses a malformed body with `400 {error: "invalid_request"}`; so does an `invite` whose code or
   username does not normalise as in step 1 of the hub, before the provider is asked and without a rate point. Every
   answer of this route's handler clears `__Host-tohe_signin`; a request refused before it (the schema's `400`, the
   origin check's `403`, the body limit's `413`) leaves the cookie to its 10 minutes or to the next start `[A]`.
2. No `__Host-tohe_signin` cookie, or one that does not parse → `400 {error: "sign_in_failed"}`.
3. **The code grant.** `authorizationCodeGrant` with the redirect URI plus `query`, the cookie's `code_verifier`, the
   expected `state` and the expected `nonce`, and an ID token required. `openid-client` checks the `state`, exchanges
   the code at the token endpoint with the client secret, and validates the ID token: signature against the
   provider's JWKS, `iss`, `aud`, `exp`, `iat` and `nonce` (OIDC Core §3.1.3.7) [V]. Any failure, or an `error` from
   the provider → `400 {error: "sign_in_failed"}`. A network failure toward the provider →
   `503 {error: "unavailable"}`. Only `iss` and `sub` are read; the tokens are dropped [ADR-0012 §4].
4. **The account**: `account_mac` = HMAC(`"account"`, iss, sub) under each live key (§3).
5. **A bound account** (a profile with that `account_mac`): the device takes that profile (§4.4 when the request
   carries a valid device cookie, otherwise a new `devices` row), with a new credential and cookie (§5). Any
   `invite` in the body is ignored and stays live `[A]`. → `200 {profileId, username, avatar, created: false}`.
6. **An unbound account with no `invite`** → `400 {error: "no_profile"}`. Nothing is written.
7. **An unbound account with an `invite`** (normalised in step 1): before the code is looked up, the request takes one point from the device's
   redemption bucket when it carries a valid device cookie, then one from the global bucket (§6). Either one empty →
   `429 {error: "try_later", retryAfter}`, without checking the code. A request that then finds a live code gives its
   points back. Then, in one transaction:
   1. Take one use of the code atomically: `UPDATE invite_codes SET uses = uses + 1`, with `consumed_at = now()` and
      `consumed_profile_id = $profileId` when that was the last one [ADR-0025], `WHERE code_mac = ANY($macs) AND consumed_at IS NULL AND revoked_at IS NULL AND expires_at > now() RETURNING
      id`, with `$profileId` a new `crypto.randomUUID()`. Concurrent sign-ins with one code wait for each
      other, and no more get the row than it has uses. No row → roll back, keep the points → `400 {error: "invalid_or_expired"}`, the same for a wrong,
      expired, used up or revoked code.
   2. If `$profileId` is in `retired_ids` → draw another and retry the transaction once `[A]`.
   3. Insert the profile with the account. A unique clash on `username` → roll back, the code stays live, one point
      of `username_check:<invite id>` → `409 {error: "username_taken"}`. A unique clash on `account_mac` (the same
      account finished twice at once) → roll back, the code stays live, and the request goes on as step 5. When the same
      account finishes twice at once with one code, or with one username, the second request finds the code consumed
      or the username taken by the first; before answering `invalid_or_expired` or `username_taken` it tries step 5
      once, and signs in when the account is now bound.
   4. The device, as in step 5.
   5. → `201 {profileId, username, avatar, created: true}`.
8. A lost answer is not replayed: the provider's code is spent, and the hub starts a new sign-in, which finds the
   account bound (step 5) [ADR-0012 §5].
9. **On the hub** (`/play/auth`): the query goes to the finish whatever it holds, so a cancelled sign-in
   (`?error=access_denied`) answers `sign_in_failed` like any other; `no_profile` says "This page is not available" and no more [ADR-0022]; `username_taken`
   offers the username screen again with the invite kept, and the next try goes through the provider again (its code
   is spent) `[A]`.

### 4.2 Use a profile: the resolver and "me" (K8)

1. **The resolver** (`resolveProfile`, the one function other modules call): every request that acts as a profile
   names `profileId`. The server reads the device cookie, finds the device, and requires `devices.profile_id =
   profileId`. Anything else (no cookie, a forged one, another profile, a malformed id) answers `404 {error:
   "not_found"}` [v1 L401].
2. The resolver is also the request's proof of use: it updates `devices.last_seen_at` and `profiles.last_used_at` at
   most once per 24 h and, when it updates the device, sets the cookie again with a fresh Max-Age (§5.2).
3. **Me** `getMe {}` → `200 {profileId, username, avatar, canInvite}` for the device's profile, with the same bookkeeping; `404
   {error: "not_found"}` without a valid device. The hub calls it to learn whether this device still holds its
   profile.

### 4.3 Sign out

`signOut {}` → `204` **(M1)** [ADR-0012 §6]. Deletes the request's device row and clears `__Host-tohe_dev`. Without a
valid device it answers `204` too, and clears the cookie `[A]`. The profile and its other devices are untouched. On the
hub, the request comes first: without the network the device stays signed in. Once the server answered, the
profile's unpushed saves are set aside, as in a switch (§4.4 step 2), and the hub shows the entry flow.

### 4.4 Switch the profile of a device (K8b)

A device holding profile A signs in with the account of profile B (§4.1 steps 5 and 7.4) [ADR-0009 §7, ADR-0012 §6].

1. **Server**: in the transaction of the sign-in, lock the device row, set `profile_id = B`, and store the hash of a new
   credential. The old credential stops working at once. A's rows are untouched: A's server data follows retention
   (§4.5) `[A]`.
2. **Device** (the hub): A's unpushed local saves are set aside, in the `setAside` store with reason
   `switched-profile`, and never pushed. Before the hub starts a sign-in on a device that holds a profile, it tells the
   player how many of A's saves are not synced; A comes back by signing in with A's account.
3. A device whose profile is deleted elsewhere, or whose row aged out or was signed out, gets `404` from the resolver
   and from `getMe`. The hub then sets that profile's unpushed saves aside the same way and shows the entry flow
   `[A]`.

### 4.5 Delete a profile; retention (K8, K8b)

1. **By the player** `deleteMe {username}`: the typed username must equal the profile's, so a stray tap does not
   delete it `[A]`. Deleted at once [v1 L342] (Q-020 may add a delay). In one transaction: the id goes to
   `retired_ids`, `identity.profile_deleted` is written, then the profile row is deleted, and with it every device
   holding it and its account binding. The username and the account are free again. → `204`, and the cookie is
   cleared.
2. **Retention job** (daily, 03:15 UTC) **(K8)**:
   - profiles unused for 90 days [v1 L392], each with its `retired_ids` row and event, as in step 1;
   - devices unseen for 90 days (no event: no other module keys data by device);
   - invite codes past their retention (§3.3) **(K8b)**.

### 4.6 Owner commands (K8b)

The owner's only tools until a console exists `[A]` [ADR-0009 §4]. A command-line entry point in `apps/api`
(`src/identity-cli.ts`), which the API image carries beside `migrate`. It reads `DATABASE_URL`,
`TOHE_IDENTITY_CODE_KEY` and `TOHE_PLAYERS_ORIGIN` (for the links); it needs no provider. Each command logs one line
naming what it did, never a code.

- **Where it runs** `[A]`: in production, interactively, by `kubectl exec -it` into the API pod; in dev, with
  `pnpm --filter @toheplay/api identity`. Never as a Job: a Job's output goes to the cluster's log pipeline, and a
  code must not.
- A command that makes a code prints it only when stdout is a terminal; otherwise it refuses and makes no code `[A]`.

| Command | Does |
| --- | --- |
| `invite create [--label <text>] [--uses <n>]` | Makes an invite code for one new person, or for `n`, 20 at most; prints its id, the link, and the expiry. The code is shown only here, once |
| `invite list` | Lists the codes not yet used up, revoked or expired: id, created, expires, how many came of how many, label |
| `invite revoke <id>` | Sets `revoked_at` on a live code |
| `invite allow <username>`, `invite deny <username>` | Gives the player the right to make invites in the hub (§4.7), or takes it back; invites already made stay live |
| `signout <username>` | For a lost or stolen device `[A]`: deletes every device holding the profile. The person signs in again on the devices they still have **(M1** drops the link codes it also deleted) |
| `limits reset` | Deletes the rows of the redemption buckets (`redeem:%`), to let invited players in during an attack on the global bucket (§6) `[A]` |

ADR-0012 §5 removed `recover`: a person who lost their devices signs in with their account.

### 4.7 Invite from the hub

`createInvite {uses?}` → `201 {code, expiresAt, uses}` [ADR-0022, ADR-0025]; `uses` is 1 to 20, and 1 when it is left out. The resolver of §4.2 comes first (`404`). Then, in this
order: `403 {error: "not_allowed"}` when the profile's `can_invite` is off; one point of `invite_create:<profile id>` (§6),
`429` when none is left; then the invite, the same row as the command's. The code is answered once and never logged. The
hub makes the link of it (`/play/invite`, or its sheet over a game, ADR-0024); `canInvite` of `getMe` tells it whether to offer that, and the server asks
again all the same.

## 5. Device credential and cookies

### 5.1 Token format

- The device credential is 32 bytes from `crypto.randomBytes`, sent as base64url (43 characters). 256 bits ≥ the 128
  bits ASVS V7.2.3 asks for [V]. It is the player's session: opaque, checked on the server on every request, stored
  only as SHA-256 (§3). JWTs are never used for it (ADR-0004) **(K8)**.
- A new credential is issued on every sign-in (§4.1), also when the device already held that profile. The server
  never adopts a credential the client brings (ASVS V7.2.4).

### 5.2 Cookies

Every cookie: `__Host-` prefix (so `Secure`, `Path=/`, no `Domain`: bound to one host), `HttpOnly`, `SameSite=Lax`
(ADR-0004; ASVS V3.3.1–V3.3.4) [V]. There is no other way to set a cookie in the API **(K8)**.

| Cookie | Host | Holds | Max-Age |
| --- | --- | --- | --- |
| `__Host-tohe_dev` **(K8)** | Players' host | Device credential | 90 days, renewed with `last_seen_at` [v1 L392] |
| `__Host-tohe_signin` **(M1)** | Players' host | One sign-in's `state`, `nonce` and `code_verifier`, base64url JSON | 10 minutes `[A]`; cleared by every finish |

- `__Host-tohe_signin` holds values that are useless without the provider's code, which only the provider's redirect
  to this browser carries, and the client secret, which only the API holds. It is not signed or encrypted `[A]`: a
  page that could replace it could only break its own sign-in, and no game can set a `__Host-` cookie (TH-37).
- **The API reads only `__Host-` cookies and ignores every other cookie** **(K8b)**. A game on its own origin under the
  players' domain can set a plain cookie for that domain, but no subdomain can set or replace a `__Host-` cookie. This
  is condition 2 of [ADR-0008](../decisions/0008-one-origin-per-game.md) §6; T-19 proves it. What a game can still do
  is TH-37.
- The games service sets no cookie (ADR-0002, rule 3; ADR-0008).
- Console and Studio cookies come with their identities (Q-016).
- **Local dev and device testing run over HTTPS** with a locally trusted certificate authority (K2). The cookie rules
  are the same in every environment, with no dev-only relaxation. Only the provider may be `http://` in dev and tests,
  on loopback (§4.1).

### 5.3 CSRF and origin checks

ASVS V3.5.1–V3.5.3 [V]. Applied by the platform to every request under `/api` **(K8)**:

1. Every state change is a `POST`; a `GET` never changes state. The provider's redirect lands on the hub
   (`/play/auth`), never on the API: the hub sends the result by a same-origin `POST` (§4.1), so this rule has no
   exception [ADR-0012 §7].
2. Every `POST` must carry `Content-Type: application/json`, which a cross-site form cannot send without a CORS
   preflight; the API answers no CORS preflight.
3. Every `POST` must carry an `Origin` equal to the players' origin, and, when present, `Sec-Fetch-Site: same-origin`.
   Otherwise `403 {error: "forbidden"}`. The origin is configured (`TOHE_PLAYERS_ORIGIN`, a chart value, ADR-0005),
   never derived from the request's `Host` header.
4. `SameSite=Lax` is a third layer against other sites only. A game's origin is on the same site as the players'
   host, so `SameSite` does not stop a request from a game; checks 2 and 3 do.
5. **Login CSRF** (an attacker's account forced onto a victim's device): a finish needs the `state` of the sign-in
   this browser started, held in its own `__Host-tohe_signin` cookie (§4.1 step 3) and checked against the
   redirect's `state`, plus the PKCE verifier [T].
6. `/ws` (realtime rooms, later) is outside `/api`, so these checks do not cover it. Its upgrade request needs its own
   check of `Origin`, built with the rooms.

Bookkeeping is not a state change in this sense: any request with a valid device, a `GET` included, may update
`last_seen_at` or `last_used_at` (at most once per 24 h) and renew the cookie's Max-Age (§4.2). It changes nothing a
player can see.

### 5.4 Expiry

- **Idle**: 90 days. A device unseen for 90 days is deleted, and its cookie expires with it.
- **Absolute**: none `[A]`. A sign-in is quick now, but a device that plays offline for weeks must not lose its profile
  by the clock; recorded as a deviation in §9.2.
- **Revocation**: deleting the device row ends it at once (§4.3, §4.5, `signout` in §4.6, a switch in §4.4).

## 6. Rate limits

`rate-limiter-flexible`'s Postgres store on the API's pool (ADR-0004), one table (§3.5).

**No limit keys on an IP address, and the API reads no client address** [ADR-0009 §4] **(K8b)**. The redemption
buckets are global, plus one per device for a request that carries a valid device cookie.

| Limit | Key | Points / window | On hit |
| --- | --- | --- | --- |
| Redemptions, all requests **(K8b)** | `redeem:global` | 30 / 600 s `[A]`. One point taken by every sign-in that uses an invite (§4.1 step 7) and every `checkUsername`, before the code is looked up; given back when the code is live | Every invite sign-in and check answers `429 {error: "try_later", retryAfter}` without checking the code, until the window ends |
| Redemptions, one device **(K8b)** | `redeem:dev:<device id>` | 10 / 600 s `[A]`, only when the request has a valid device; taken before the global point, given back the same way | `429` for that device, without spending a global point |
| Username checks per invite **(K8b)** | `username_check:<invite id>` | 30 / 600 s `[A]`; `checkUsername` and each `username_taken` | `429` |
| Invites made in the hub | `invite_create:<profile id>` | 20 / 86 400 s `[A]`; each `createInvite` of a player who may (§4.7) | `429 {error: "try_later", retryAfter}` |
| Save pushes **(K8)** | `save_push:<profile id>` | 60 / 600 s `[A]` ([K11](../plans/m0-walking-skeleton/packets/k11-save-sync.md) V6); used by `saves` through `IdentityModule.limitSavePush` ([save sync](contracts/save-sync.md)) | `429 {error: "try_later", retryAfter}` with `Retry-After` |

- **Take first, give back on success.** A point is consumed before the code is looked up. The consume is one atomic
  statement in the limiter's store, so concurrent requests cannot all pass on one remaining point.
- **What the global bucket buys.** At most 30 code checks per 10 minutes reach a wrong code; against invite codes of
  100 bits, no chance worth counting. A sign-in with an invite also needs a real account at the provider.
- **Sign-ins without an invite are not limited by us** `[A]`: start writes nothing (§3.4), and a finish only reaches
  the database after the provider has issued a code for a real account and the `state` matched. The provider limits
  its own endpoints (TH-42).
- **The accepted risk** (TH-36). An attacker who keeps sending wrong codes keeps the global bucket empty, and then no
  new person can enter for as long as they keep sending. Players who hold a profile still sign in on any device and
  play. The owner's lever is `limits reset` (§4.6), which buys one window.
- **Store failure**: if the limiter cannot reach Postgres, routes that need it fail closed with `503 {error:
  "unavailable"}` **(K8)**.

## 7. What a player can learn

- **Usernames exist** (accepted, ADR-0009 §8). `checkUsername` and `username_taken` tell an invited person whether a
  username is in use. Both need a live invite code and spend that code's own bucket. No route lists usernames.
- **Codes**: a wrong, expired, consumed or revoked code gets the same `400 {error: "invalid_or_expired"}`.
- **Accounts**: `no_profile` tells a person that their own account holds no profile, which they can only learn about
  an account they control. Nothing tells which account a profile is bound to.
- **Profiles**: another profile's id answers `404 {error: "not_found"}`, the same as a missing one [v1 L401].

## 8. Threat model (STRIDE)

Assets: A1 a profile and its saves; A2 device credentials; A3 invite codes; A4 the set of usernames; A5 stored secrets,
the code key and the client secret; A6 the owner's commands; A7 account bindings.

| # | STRIDE | Asset | Threat | Mitigation | Test |
| --- | --- | --- | --- | --- | --- |
| TH-09 | Spoofing | A2 | Credential fixation: a credential known to an attacker still works after a sign-in | A new credential on every sign-in; a client-supplied credential is never adopted (§5.1) | T-17 |
| TH-10 | Spoofing | A1 | Cross-site request forgery, including a bypass of the origin check | `POST` only, JSON content type, exact `Origin`, `Sec-Fetch-Site`, `SameSite=Lax` (§5.3) | T-12 |
| TH-13 | Tampering | A1 | Acting as another profile by sending its id | The resolver checks the device's profile on every request; a mismatch is `not_found` (§4.2) | T-03, T-04 |
| TH-15 | Tampering | A1, A3, A7 | Races: one code used twice, one username or account taken twice, a switch racing a delete | Atomic consume with `RETURNING`; unique indexes on `username` and `account_mac`; the device row locked in a switch (§4.1, §4.4) | T-14, T-15 |
| TH-18 | Information disclosure | A5, A7 | A database dump yields usable secrets, or joins profiles to Google accounts | Hashed credentials; codes and accounts as keyed MACs; the key outside the database (§3) | T-91 |
| TH-22 | Denial of service | A1 | Flooding profile and device rows | Only an invite creates a profile; a device row exists only with a profile; starting a sign-in writes nothing; 90-day retention (§3) | T-13 |
| TH-24 | Elevation of privilege | A1 | Access that outlives a deletion or a sign-out | Devices deleted with their profile in one transaction; sign-out deletes the device row; the deletion event makes other modules drop the data (§3.7, §4.3, §4.5) | T-06, T-34, T-36 |
| TH-33 | Spoofing | A2 | A dev-only relaxation that leaks into production | The same cookie rules everywhere (§5.2); an `http://` provider only when the players' host is loopback, checked at start (§4.1) | T-12, T-40 |
| TH-34 | Spoofing | A1, A3 | Guessing invite codes, with no IP limits | 100-bit codes, few uses, short expiry; the global and per-device buckets, checked before the code; an invite also needs a real account (§6) | T-14, T-18 |
| TH-35 | Information disclosure | A4 | An invited person learns which usernames exist | Accepted (ADR-0009). Only with a live invite code, within its bucket; no listing (§7) | T-15 |
| TH-36 | Denial of service | A3 | An attacker keeps the global bucket empty: no new person can enter | Accepted (§6). Players with a profile sign in and play on; `limits reset` buys a window | T-18, T-35 |
| TH-37 | Spoofing, denial of service | A2 | A game's origin under the players' domain (ADR-0008) tosses cookies at the players' host, or evicts `__Host-tohe_dev` from the jar `[A]` | The API reads only `__Host-` cookies (§5.2), which no game can set or replace; an evicted device signs in again. The conformance kit fails a game that writes a cookie; only reviewed first-party games are served (Q-010) | T-19 |
| TH-38 | Spoofing | A1 | A lost or stolen device keeps the profile | The owner's `signout` (§4.6); the person signs in again elsewhere; no self-service device list at MVP (§9.2, V7.5.2) | T-35 |
| TH-39 | Information disclosure | A3 | A code leaks through a URL: history, `Referer`, logs | Invite codes travel in the URL fragment; the hub strips it and the redirect's query at once; `Referrer-Policy: no-referrer` on `/play`. The provider's code does reach the edge's log as a query on `/play/auth` `[A]`: it is single use, short-lived, bound to the PKCE verifier in the browser's cookie and useless without the client secret | K5b's tests, T-39 |
| TH-40 | Elevation of privilege, information disclosure | A6 | Someone runs the owner's commands, or a code they print reaches a log | They need the database and the code key, which is access to production already. Codes print only to a terminal, by `kubectl exec -it`, never from a Job (§4.6) | T-35 |
| TH-42 | Denial of service | A1 | Entry depends on the provider: it is down, blocks our client, or is flooded through our start route | Accepted [ADR-0012, Consequences]: devices that hold a profile play and sync on; the provider limits its own endpoints; a failed discovery is retried on the next sign-in (§4.1) | T-38 |
| TH-43 | Spoofing | A7 | Login CSRF or a mixed-up flow binds an attacker's account to a victim's device, or a forged ID token | `state`, `nonce` and PKCE from the browser's own `__Host-tohe_signin`; the ID token's signature, `iss`, `aud`, `exp` and `nonce` checked by `openid-client` (§4.1 step 3, §5.3 item 5) | T-37, T-38 |
| TH-44 | Spoofing | A1, A7 | A Google account is taken over, and with it the profile | Accepted: the provider's own protections are the account's (§2.3) | — |

## 9. OWASP ASVS checklist

- **Version**: OWASP ASVS **5.0.0** (30 May 2025), the latest on [asvs.owasp.org](https://asvs.owasp.org/) on
  2026-12-07 [V]. Requirement text and levels come from the
  [5.0.0 CSV](https://github.com/OWASP/ASVS/raw/v5.0.0/5.0/docs_en/OWASP_Application_Security_Verification_Standard_5.0.0_en.csv)
  [V]. Authentication is **V6**, session management **V7**, OAuth and OIDC **V10**.
- Level 2 means every L1 and L2 requirement. Requirements about features this model does not have (passwords, SAML,
  phone codes) are `N/A`.
- **Status**: `Design` (met by the section named), `Test` (proved by the test named), `N/A` (with why), `Partial`
  (met with a stated deviation), `Gap` (not met; accepted for now).

### 9.1 V6 Authentication

| Req | L | Requirement (short) | Status |
| --- | --- | --- | --- |
| 6.1.1 | 1 | Rate limiting and anti-automation documented, avoiding malicious lockout | Partial: §6. Emptying the global bucket is an accepted denial of entry for new people (TH-36); no lockout of a profile exists. Test T-18 |
| 6.1.3 | 2 | All authentication pathways documented with their strength | Design §2.3 |
| 6.2.x | 1–2 | Password rules | N/A: no passwords |
| 6.3.1 | 1 | Stuffing and brute-force controls as documented | Design §6; Test T-18 |
| 6.3.2 | 1 | No default accounts | Design: profiles come only from invite codes; the owner has no profile by default |
| 6.3.3 | 2 | MFA, or a combination of single factors | Partial: delegated to the provider's own factors (§2.3) |
| 6.3.4 | 2 | No undocumented pathways; consistent strength | Design §2.3; Test T-92 |
| 6.4.1 | 1 | Initial secrets random and short-lived | Partial: invite codes are random and hold for a set number of people, 1 unless more was asked for, but live 7 days `[A]` so a friend has time to open them (§3.3) |
| 6.4.2 | 1 | No hints or secret questions | Design: none exist |
| 6.5.1 | 2 | Lookup secrets usable once | Design §4.1; Test T-14 |
| 6.5.2 | 2 | Low-entropy lookup secrets hashed | Design §3: codes stored as keyed MACs |
| 6.5.3 | 2 | Codes from a CSPRNG | Design §3, §5.1 (`node:crypto`) |
| 6.6.x | 2 | Phone codes | N/A: no phone channel |
| 6.8.x | 2 | Identity providers: the user is identified by issuer and subject, never by a claim the provider does not guarantee unique | Design §3, §4.1: only `iss` and `sub`, as a MAC |

### 9.2 V7 Session management

| Req | L | Requirement (short) | Status |
| --- | --- | --- | --- |
| 7.1.1 | 2 | Idle and absolute limits documented; deviations justified | Partial: 90 days idle, no absolute limit (§5.4) `[A]` |
| 7.1.2 | 2 | Concurrent sessions per account documented | Design §2.1: a profile may be held by any number of devices `[A]` |
| 7.2.1 | 1 | Tokens verified in a trusted backend | Design §4.2 |
| 7.2.2 | 1 | Dynamically generated tokens | Design §5.1 |
| 7.2.3 | 1 | Reference tokens ≥ 128 bits from a CSPRNG | Design §5.1 (256 bits) |
| 7.2.4 | 1 | New token on authentication | Design §5.1; Test T-17 |
| 7.3.1 | 2 | Inactivity timeout | Design §5.4 (90 days); Test T-06 |
| 7.3.2 | 2 | Absolute lifetime | Gap, accepted (§5.4) |
| 7.4.1 | 1 | Terminated sessions unusable | Design §4.3, §4.4, §4.5; Test T-17, T-34, T-36 |
| 7.4.2 | 1 | Sessions end when an account is disabled or deleted | Design §4.5; Test T-34 |
| 7.4.4 | 2 | Visible logout | Design §4.3; Test T-36 |
| 7.4.5 | 2 | Admins end sessions of a user | Design §4.6 (`signout`); Test T-35 |
| 7.5.2 | 2 | Users see and end their sessions | Gap: no device list; sign-out ends this device's, the owner's `signout` all of them `[A]` |

### 9.3 Related requirements outside V6 and V7

| Req | L | Requirement (short) | Status |
| --- | --- | --- | --- |
| 3.3.1–3.3.4 | 1–2 | `Secure`, `__Host-`, `SameSite`, `HttpOnly` | Design §5.2; Test T-12, T-19 |
| 3.5.1–3.5.3 | 1 | CSRF defences, non-safe methods | Design §5.3; Test T-12 |
| 3.5.4 | 2 | Separate applications on separate hosts | Design §5.2 (players' host, one host per game) |
| 10.x | 1–2 | OAuth client: code flow with PKCE, `state` and `nonce` bound to the user agent, ID token validated, tokens not kept, the client secret on the server only | Design §4.1, §5.2; Test T-37, T-38 |

## 10. Test plan

- **Unit**: pure functions, no database (Vitest).
- **Integration**: the `identity` module against a throwaway Postgres from Testcontainers (ADR-0006), through its HTTP
  routes, with a fake clock and a recording outbox subscriber. Most tests stand a fake provider behind the
  `OidcProvider` seam (`test/support/fake-provider.ts`): a "code" is the subject, and the redirect must carry the
  started state. `sign-in-provider.int` runs the real code grant through `openid-client` against the mock provider
  (`ghcr.io/navikt/mock-oauth2-server`, the tag `deploy/compose/compose.yaml` pins) in a container, behind a proxy that
  can take it away: the tests post its login form with a subject of their choosing and follow its redirect. Never the
  owner's databases, never Google.
- **End to end**: the Play hub's suite signs in through the same mock's login page (packet `identity-oidc`).
- Names are the Vitest `describe › it` strings. IDs of removed tests (T-11, T-16) are not reused.

| ID | Level | Test | Proves |
| --- | --- | --- | --- |
| T-03 **(K8)** | Integration | `identity.int › answers not_found for another profile's id` | TH-13 |
| T-04 **(K8)** | Integration | `identity.int › answers not_found without a device cookie or with a forged one` | TH-13 |
| T-06 **(K8)** | Integration | `identity.int › retention deletes profiles unused and devices unseen for 90 days, retires the profile ids and emits identity.profile_deleted for each; a profile used only through the resolver survives` | §4.5, TH-24 |
| T-12 **(K8)** | Integration | `identity.int › __Host-tohe_dev has Secure, HttpOnly, SameSite=Lax, Path=/ and no Domain; POSTs without JSON, with another Origin or with cross-site Sec-Fetch-Site answer 403` | §5.2, §5.3, TH-10, TH-33 |
| T-13 **(M1)** | Integration | `sign-in.int › a first sign-in with an invite and a free username creates the profile bound to the account and its device, sets the cookie and consumes the code; a second sign-in of that account on another browser gets the same profile without an invite and leaves an invite it carries live` | §4.1, TH-22 |
| T-14 **(M1)** | Integration | `sign-in.int › an invite is single use; of two concurrent sign-ins of two accounts with one code exactly one creates a profile; expired, revoked and wrong codes answer the same 400`; `sign-in.int › the same account finishing twice at once ends with one profile: with two invites the other stays live; with one invite or one username the second signs in` | §4.1, TH-15, TH-34 |
| T-15 **(K8b)** | Integration | `usernames.int › refuses usernames outside the pattern and non-ASCII look-alikes, stores lower case, keeps one owner under concurrent sign-ins; checkUsername needs a live invite and stops at its bucket` | §2.2, §4.1, TH-15, TH-35 |
| T-17 **(M1)** | Integration | `sign-in.int › a device holding A that signs in as B holds only B, with a new credential; the old credential answers not_found; A is unchanged; signing in again as B gives yet another credential` | §4.4, §5.1, TH-09 |
| T-18 **(K8b)** | Integration | `rate-limits.int › of 50 concurrent wrong redemptions at most 30 reach the code check; then every redemption answers 429 before the code is checked; a live code gives its point back; a device stops at 10 without spending global points; X-Forwarded-For changes nothing; a bound account signs in through all of it` | §6, TH-34, TH-36 |
| T-19 **(K8b)** | Integration and unit | `cookies.int › a valid credential in a cookie without the __Host- prefix is ignored`; `cookie-guard › cookies › no code outside platform/http.ts reads a cookie` | §5.2, TH-37 |
| T-34 **(K8b)** | Integration | `me.int › getMe answers the device's profile; deleteMe needs the username, retires the id, frees the username and the account, deletes the devices, emits identity.profile_deleted and clears the cookie` | §4.2, §4.5, TH-24 |
| T-35 **(M1)** | Integration | `owner-cli.int › invite create, list and revoke; signout deletes every device of the profile; limits reset empties the redemption buckets; a command that makes a code refuses without a terminal; no log line holds a code` | §4.6, TH-36, TH-38, TH-40 |
| T-36 **(M1)** | Integration | `sign-in.int › signOut deletes only this device, clears the cookie, and the credential then answers not_found; the profile's other devices keep it` | §4.3, TH-24 |
| T-37 **(M1)** | Integration | `sign-in.int › finish refuses without the sign-in cookie, with another state, with a code from another sign-in or a provider error, and clears the cookie every time`; `sign-in.int › an unbound account without an invite answers no_profile and writes nothing`; `sign-in-provider.int › the real code grant: a new account with an invite gets a profile, and signs in again without one`; `sign-in-provider.int › finish refuses a code from another sign-in, a wrong nonce or verifier, and a code used twice, and writes nothing` | §4.1, TH-43 |
| T-38 **(M1)** | Integration | `sign-in-provider.int › start answers the provider's URL with scope openid only, S256 and prompt`; `sign-in-provider.int › an unreachable provider answers 503 and the next sign-in works once it is back`; `sign-in-provider.int › a discovery that fails is tried again on the next sign-in`; `sign-in.int › an unreachable provider answers 503 to start and finish, and the next sign-in works once it is back`; `oidc › maps a timeout, an abort, a failed fetch and a 5xx of the provider to unavailable, and a refusal to failed` | §4.1, TH-42 |
| T-39 **(M1)** | End to end | `sync.spec › with the API cut by page.route › (7) the hub strips the redirect's query from its address at once` | TH-39 |
| T-40 **(M1)** | Unit | `loadApiConfig › requires TOHE_PLAYERS_ORIGIN, TOHE_IDENTITY_CODE_KEY, at least one game in TOHE_KNOWN_GAMES and the sign-in provider`; `loadApiConfig › takes an http:// issuer only with a loopback players origin: the mock provider in dev and tests (ADR-0012 §8)` | §4.1, TH-33 |
| T-65 **(K8)** | Integration | `rate-limits.int › routes that need the limiter answer 503 when its store is unreachable` | §6 |
| T-91 **(M1)** | Integration | `storage.int › after every flow runs, no identity table holds a plaintext credential, code, sign-in check or the account's subject, and no column or limiter key holds an IP address` | §3, §6, TH-18 |
| T-92 **(M1)** | Integration | `routes.int › the identity route table equals the flows of §4.1 to §4.5; nothing else is mounted` | V6.3.4 |

## 11. Libraries

Exactly the set of ADR-0004 that this model uses. Any other dependency is a T3 change (ADR-0006).

| Package | Used for here |
| --- | --- |
| `openid-client` | The provider's discovery, the authorization URL with PKCE, the code grant and the ID token's validation (§4.1) **(M1)** |
| `rate-limiter-flexible` | Every limiter of §6, on its Postgres store **(K8)** |
| `node:crypto`, `Buffer` | `randomBytes`, `randomInt`, `randomUUID`, SHA-256, HMAC-SHA-256, base64url |

`openid-client` brings `jose` and `oauth4webapi`, by the same maintainer `[T]`. ADR-0004's `otplib`, `argon2` and
`@simplewebauthn/server` have no use in this model. Database access is Kysely (ADR-0003).

## 12. Open questions

Each is an entry in [questions.md](../questions.md). Until one is answered, the spec keeps the default named.

| Question | Blocks | Default until answered |
| --- | --- | --- |
| Q-016: Staff and Studio identities | Console and Studio sign-in | The owner acts through the commands of §4.6 |
| Q-020: The 7 days before an account is deleted (here: whether a profile's deletion waits) | §4.5 | A profile is deleted at once |

Q-004, Q-011, Q-012, Q-013, Q-014, Q-015, Q-017, Q-018, Q-019 and Q-021 are resolved by
[ADR-0009](../decisions/0009-private-app-for-friends.md); ADR-0012 keeps Q-019's answer: an account never creates a
profile without an invite.

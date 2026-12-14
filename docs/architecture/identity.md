---
id: ARCH-identity
title: Identity: model, flows, sessions and threat model
status: accepted
date: 2026-12-13
sources:
  - docs/decisions/0009-private-app-for-friends.md
  - docs/decisions/0008-one-origin-per-game.md
  - docs/decisions/0004-identity-own-module.md
  - docs/decisions/0011-schemas-under-one-prefix.md
  - docs/research/2026-12-07-auth-options.md
  - docs/architecture/overview.md
  - archive/v1/tohe-PRD.md
  - https://asvs.owasp.org/ (OWASP ASVS 5.0.0, read 2026-12-07)
  - https://github.com/OWASP/ASVS/raw/v5.0.0/5.0/docs_en/OWASP_Application_Security_Verification_Standard_5.0.0_en.csv
---

# Identity: model, flows, sessions and threat model

The model follows [ADR-0009](../decisions/0009-private-app-for-friends.md) (accepted 2026-12-13), which supersedes the
K7 model this spec first carried.

The spec the `identity` module in `apps/api` is built and tested against
([ADR-0004](../decisions/0004-identity-own-module.md)). It describes the target. Status and order live in
[the M0 plan](../plans/m0-walking-skeleton/plan.md), never here.

## 1. Scope and tags

- **The model.** Tò He is a private app for a group of friends. One person has one profile with one username. A
  device holds one profile at a time. Only the owner lets new people in, with invite codes. An account is optional:
  one or more passkeys on the profile (ADR-0009).
- **Who builds what.** M0 builds everything except passkeys.
  - Packet [K8](../plans/m0-walking-skeleton/packets/k8-device-profiles.md) built devices, the device cookie, the CSRF
    and origin checks, the outbox event, retired ids and the save-push limit.
  - Packet [K8b](../plans/m0-walking-skeleton/packets/k8b-identity-private.md) reshapes that into this model.
  - Passkeys (§3.5, §4.7) come after M0 `[A]` (ADR-0009 §6).

| Tag | Meaning |
| --- | --- |
| **(K8)** | Built by packet K8, kept as this spec says |
| **(K8b)** | Added or changed by packet K8b |
| **(after M0)** | Specified now, built after M0 |
| `[ADR-0009 §N]` | Rule decided by ADR-0009, decision N |
| `[v1 Lnnn]` | Rule taken from the v1 PRD, `archive/v1/tohe-PRD.md`, line nnn |
| `[new]` | Mechanics added by this spec, not in ADR-0009 or v1 |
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
| **Profile** | One person. A username, an avatar, a UUID key. Saves belong to the profile [v1 L128] | One per person, created only by an invite code [ADR-0009 §2, §4]. Deleted after 90 days unused [v1 L392] |
| **Username** | The person's only identity, shown to other players | §2.2 |
| **Device** **(K8)** | One browser or installed app, known by a random credential in a cookie (§5.2) | Holds exactly one profile [ADR-0009 §3] **(K8b)**. Deleted after 90 days unseen [v1 L392]. Stores no user agent, IP or fingerprint [v1 L709] |
| **Invite code** **(K8b)** | A single-use code that creates one profile | Issued only by the owner; 7 days `[A]` [ADR-0009 §4] |
| **Link code** **(K8b)** | A single-use code that puts an existing profile on a device | Issued by a device holding the profile (10 minutes) or by the owner for recovery (7 days) [ADR-0009 §5] |
| **Passkey** **(after M0)** | A WebAuthn credential on a profile. The optional "account" | Signing in with one puts its profile on the device [ADR-0009 §6] |
| **Owner** | The person who runs Tò He | Acts through commands with database access (§4.6), a console later `[A]`. Staff and Studio identities: Q-016 |

- A profile may be held by several devices at once: a person's phone and laptop `[A]`. A link code adds a device; it
  never removes the profile from the device that issued it.
- Every request that plays or saves needs a profile. There is no anonymous play and no level system: a device without
  a profile sees only the entry flow (§4.1), which needs the network once [ADR-0009 §3].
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
- A deleted profile frees its username at once `[A]`; someone else may take it later [ADR-0009, Consequences]. The
  risk: the new holder can pass for the old one, and the owner's `recover <username>` (§4.6) reaches the new holder.
  So `recover` prints the profile's creation date, and the owner checks it is the person they mean.

### 2.3 Ways in

ASVS V6.1.3 and V6.3.4 ask for every authentication pathway to be listed [V]. These are all of them.

| Way in | Surface | Proves | Section |
| --- | --- | --- | --- |
| Device credential **(K8)** | Players' host | Possession of the device cookie | §5 |
| Invite code **(K8b)** | Players' host | Possession of a code the owner gave; creates a new profile | §4.1 |
| Link code **(K8b)** | Players' host | Possession of a code shown on a device holding the profile, or given by the owner | §4.3 |
| Passkey **(after M0)** | Players' host | Possession of the authenticator | §4.7 |
| Owner command **(K8b)** | None: a process with database access | Access to the database and the code key | §4.6 |

## 3. Data model

All tables live in the Postgres schema `tohe_identity` (ADR-0011: every schema of the rebuild is `tohe_<name>`),
accessed with Kysely (ADR-0003). No other module reads them
(ADR-0002, rule 1). Other modules learn about changes through outbox events (§3.7). `now()` in this spec is the
API's clock, passed to SQL as a parameter, so tests can move it (K8b). Every stamp and every comparison uses that one
clock, which is safe with one API replica (ADR-0002); several replicas would shift expiry and the replay window by
their clock skew `[A]`.

**Secrets at rest** [new]. Only derived values are stored:

| Secret | Entropy | Stored as | Why |
| --- | --- | --- | --- |
| Device credential | 256 bits, `crypto.randomBytes(32)` | SHA-256, `bytea` (32 bytes) | Far above the 112 bits ASVS V6.5.2 asks of a plain hash of lookup secrets, applied by analogy [V] |
| Invite code | 100 bits (20 Crockford base32 characters) | HMAC-SHA-256 under the code key, over the length-prefixed fields (`"invite"`, code) | The MAC must be computable from the code alone to be looked up; a database dump alone yields nothing |
| Link code | 50 bits (10 Crockford base32 characters) | HMAC-SHA-256 under the code key, over (`"link"`, code) | As above; a short code must not be searched from a dump |
| Passkey challenge **(after M0)** | 256 bits | Plain, at most 5 minutes, then deleted | The WebAuthn library compares it as it is [T] |

- **Length prefix**: every MAC input is a sequence of fields, each written as a 4-byte big-endian length then its
  UTF-8 bytes, so no two different field lists produce the same input.
- **The code key** `TOHE_IDENTITY_CODE_KEY`: 32 random bytes, base64url, from a Kubernetes Secret by reference
  (ADR-0005), never in the database. Every MAC row carries `key_id smallint`; M0 has one key, id 1 `[A]`. A rotation
  adds a second live key, and a lookup then matches the MAC under each live key (`code_mac = ANY($macs)`).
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
- **A device row never exists without a profile** **(K8b)**. It is created in the transaction that gives it its
  profile (an invite or a link code, later a passkey), and it is deleted with its profile. So there is no "empty
  device" state to handle, and nothing to limit before a profile exists.
- Retention: deleted when `last_seen_at` is older than 90 days [v1 L392]. Its profile stays, and follows its own
  retention (§3.2).

### 3.2 `profiles`

| Column | Type | Notes |
| --- | --- | --- |
| `id` | `uuid` PK | A UUIDv4 the client generates and sends with the invite (§4.1). It is the redemption's idempotency key, and it never changes **(K8)** |
| `username` | `text` NOT NULL UNIQUE | §2.2, CHECK on the pattern **(K8b)** |
| `avatar` | `text` NOT NULL | A key from the closed set `avatar-1` … `avatar-8` (K8 I5) `[A]`; random when the client sends none **(K8)** |
| `created_at`, `last_used_at` | `timestamptz` NOT NULL | `last_used_at` updated at most once per 24 h **(K8)** |

- Index: `(last_used_at)` for retention.
- Retention: deleted when unused for 90 days [v1 L392], with its devices, link codes and passkeys, its id retired and
  its event written (§3.7, §4.5).
- K8b drops the K7 columns `device_id`, `account_id`, `public_id`, `name`, `pin_hash`, `pin_key_id` and `age_band`
  with their constraints (§3.9).

### 3.3 `invite_codes` (K8b)

| Column | Type | Notes |
| --- | --- | --- |
| `id` | `uuid` PK | Shown to the owner to list and revoke; not a secret |
| `code_mac`, `key_id` | `bytea` NOT NULL UNIQUE, `smallint` NOT NULL | §3 |
| `label` | `text` NULL | The owner's note, at most 64 characters, shown only by the owner's commands `[A]` |
| `created_at`, `expires_at` | `timestamptz` NOT NULL | `expires_at` = `created_at` + 7 days `[A]` [ADR-0009 §4] |
| `consumed_at`, `consumed_profile_id`, `consumed_device_id` | `timestamptz`, `uuid`, `uuid` NULL | Set together when redeemed. The ids serve the replay of §4.1 step 6; no FK, so a deleted row leaves a bare value |
| `redeem_nonce_hash` | `bytea` NULL | SHA-256 of the client's redemption nonce (§4.1 step 3), for the replay |
| `revoked_at` | `timestamptz` NULL | Set by the owner (§4.6) |

- Retention: deleted 30 days after it expired, was consumed or was revoked `[A]`.

### 3.4 `link_codes` (K8b)

| Column | Type | Notes |
| --- | --- | --- |
| `id` | `uuid` PK | |
| `profile_id` | `uuid` NOT NULL FK → `profiles` ON DELETE CASCADE | The profile the code puts on a device |
| `issuer` | `text` NOT NULL | `device` or `owner` (CHECK) |
| `code_mac`, `key_id` | `bytea` NOT NULL UNIQUE, `smallint` NOT NULL | §3 |
| `created_at`, `expires_at` | `timestamptz` NOT NULL | +10 minutes for `device` [v1 L390], +7 days for `owner` `[A]` |
| `consumed_at` | `timestamptz` NULL | |

- One live code per profile and issuer: issuing a new one deletes the live one of the same issuer, in the same
  transaction.
- Retention: deleted 1 hour after it expired or was consumed, so a replay is refused until then.

### 3.5 `passkeys` and `passkey_challenges` (after M0)

`passkeys`: `credential_id bytea PK`, `profile_id uuid NOT NULL FK → profiles ON DELETE CASCADE`, `public_key bytea
NOT NULL`, `sign_count bigint NOT NULL`, `transports text[] NOT NULL`, `created_at`, `last_used_at`.

`passkey_challenges`: `id uuid PK`, `purpose text` (`register` or `sign_in`, CHECK), `challenge bytea NOT NULL`,
`profile_id uuid NULL` (set for `register`), `binding_hash bytea NOT NULL` (SHA-256 of the `__Host-tohe_pk` cookie,
§5.2), `created_at`, `expires_at` (+5 minutes `[A]`), `consumed_at NULL`. Deleted 1 hour after `expires_at`.

### 3.6 `rate_limits` (K8)

The table `rate-limiter-flexible` uses for its Postgres store: `key varchar(255)` PK, `points integer`, `expire
bigint` (epoch milliseconds). Identity's migration creates it with the library's own layout, and the limiters run
with `tableCreated: true`, so the API creates no table on start (rate-limiter-flexible 11.7.1,
`lib/RateLimiterPostgres.js` and `types.d.ts`, read 2026-12-07) [V]. Every limiter of §6 shares it; the key prefix
keeps them apart. No key holds an IP address **(K8b)**.

### 3.7 Events published

Written to `tohe_identity.outbox` in the transaction of the change (ADR-0002, rule 1; the outbox of
[overview, Events and jobs](overview.md#events-and-jobs)):

| Event | When | Consumers |
| --- | --- | --- |
| `identity.profile_deleted` **(K8)** | A profile was deleted, by the player (§4.5) or by retention. Carries `{profileId}` | Every module holding profile data (`saves`) |

- **No silent deletion**. A foreign-key cascade emits no event, so no profile row is ever removed by a cascade alone:
  every path that deletes profiles first selects their ids, writes their events and `retired_ids` rows, then deletes,
  in one transaction. The cascades from `profiles` to devices, link codes and passkeys only clean up identity's own
  rows.

### 3.8 `retired_ids` (K8)

| Column | Type | Notes |
| --- | --- | --- |
| `kind` | `text` NOT NULL | `profile_id` (CHECK) **(K8b** narrows the CHECK) |
| `value` | `text` NOT NULL | The retired id |
| `retired_at` | `timestamptz` NOT NULL | |

- PK `(kind, value)`. Kept forever; a row is a few dozen bytes.
- A profile id that ever existed can never be created again, so no other module ever sees a deleted id come back.
  Usernames are not retired (§2.2).

### 3.9 What K8 created and what K8b changes

K8's migration created `devices`, `profiles` (the K7 shape), `retired_ids`, `rate_limits` and `outbox`. Merged
migrations are never edited; the one exception, ADR-0011 (decision 3), renamed the schema of both migrations to
`tohe_identity` in place, before any database outside dev and tests held them. K8b adds one migration [new]:

1. It **refuses to run** when `tohe_identity.profiles` or `tohe_identity.devices` holds a row, with a message to reset
   the dev database. Nothing is deployed before K9, so only dev and test databases have K8 rows `[A]`.
2. `profiles`: drops the K7 columns and their constraints and indexes (§3.2); adds `username` with its CHECK and
   unique index.
3. `devices`: adds `profile_id` NOT NULL with its FK and index.
4. Creates `invite_codes` and `link_codes`.
5. Narrows the `retired_ids` CHECK to `profile_id`.
6. Deletes the limiter rows of the limiters ADR-0009 §8 removed (`ip_device:%`, `profile_churn:%`), so no IP
   address stays stored.

## 4. Flows

Shapes are illustrative (`name {fields}` → `status {fields}`); the paths are in packet K8b and the checked-in
OpenAPI document. Every state change is a `POST` (§5.3). Every refusal is `{error: "<code>"}`.

**Codes on input** [new]: Crockford base32. The server upper-cases the input, reads `I` and `L` as `1` and `O` as `0`,
strips dashes and spaces, then checks the length (20 for an invite, 10 for a link code) before any database read. A
wrong length is `400 {error: "invalid_request"}`, which reveals nothing and takes no rate point.

**Links** `[A]`: an invite is delivered as `https://<players' host>/play/join#invite=<code>`, a link code as
`https://<players' host>/play/join#link=<code>`. The code sits in the fragment, which the browser never sends to a
server, so it reaches no edge or API log and no `Referer`. Either code can also be typed on the same `/play/join`
screen; the length tells them apart. The site (`/`) never handles a code. The hub removes the fragment at once
(`history.replaceState`), so the code does not linger in history, and `/play` sets `Referrer-Policy: no-referrer` as a
second layer (TH-39).

### 4.1 Enter with an invite (K8b)

1. The hub generates `profileId = crypto.randomUUID()` and keeps it on the device with the username the player types
   (packet K5b).
2. **Check a username** `checkUsername {code, username}` → `200 {available: boolean}`. It spends the redemption
   buckets like a redemption (step 4), and gives the point back when the code is live. A dead code answers as a failed
   redemption (step 5.2). Limit: `username_check:<invite id>` (§6). It reserves nothing. Only someone holding a live
   invite can ask, so only invited people learn which usernames exist (§7).
3. **Redeem** `redeemInvite {code, username, profileId, nonce, avatar?}`. `nonce` is 32 random bytes the hub draws for
   this redemption (base64url) and sends only in this body. The schema refuses a malformed code, username, id or nonce
   with `400` first.
4. Before the code is looked up, the request takes one point from the device's redemption bucket when it carries a
   valid device cookie, then one from the global bucket (§6). Either one empty → `429 {error: "try_later",
   retryAfter}`, without checking the code. A request that then finds a live code, or a valid replay (step 6), gives
   its points back.
5. In one transaction:
   1. Consume the code atomically: `UPDATE invite_codes SET consumed_at = now(), consumed_profile_id = $profileId,
      redeem_nonce_hash = sha256($nonce) WHERE code_mac = ANY($macs) AND consumed_at IS NULL AND revoked_at IS NULL
      AND expires_at > now() RETURNING id`. Of two concurrent redeems, exactly one gets the row.
   2. No row: try the replay of step 6. Otherwise roll back, keep the points taken in step 4, and answer `400 {error:
      "invalid_or_expired"}`, the same for a wrong, expired, consumed or revoked code.
   3. If `profileId` exists or is in `retired_ids` → roll back, the code stays live → `409 {error:
      "profile_id_taken"}`. A row is never re-owned. The hub draws a new id and redeems again.
   4. Insert the profile. A unique clash on `username` → roll back, the code stays live, one point of
      `username_check:<invite id>` → `409 {error: "username_taken"}`.
   5. The device: a request with a valid device cookie switches that device to the new profile (§4.4). Otherwise
      insert a `devices` row. Either way, issue a new device credential, set `__Host-tohe_dev` (§5), and store the
      device id in `consumed_device_id`.
6. **Replay of a lost answer** [new]: when the code was consumed less than 10 minutes ago `[A]` with this same
   `profileId` and `SHA-256(nonce)` equals `redeem_nonce_hash`, and the device `consumed_device_id` still holds that
   profile, the server answers as a success. It gives that same device row a new credential and sets the cookie; it
   never adds a row, so replays cannot multiply devices. The nonce travels only in request bodies, never in a URL or a
   log, so only the page that redeemed can replay. Any other case is a failed redemption (step 5.2). If the hub lost
   the nonce too (a reload), the owner's `recover` (§4.6) brings the profile back.
7. → `201 {profileId, username, avatar}` (`200` for a replay).

### 4.2 Use a profile: the resolver and "me" (K8)

1. **The resolver** (`resolveProfile`, the one function other modules call): every request that acts as a profile
   names `profileId`. The server reads the device cookie, finds the device, and requires `devices.profile_id =
   profileId`. Anything else (no cookie, a forged one, another profile, a malformed id) answers `404 {error:
   "not_found"}` [v1 L401] **(K8b** changes the ownership check from `profiles.device_id` to `devices.profile_id`).
2. The resolver is also the request's proof of use: it updates `devices.last_seen_at` and `profiles.last_used_at` at
   most once per 24 h and, when it updates the device, sets the cookie again with a fresh Max-Age (§5.2).
3. **Me** `getMe {}` → `200 {profileId, username, avatar}` for the device's profile, with the same bookkeeping; `404
   {error: "not_found"}` without a valid device **(K8b)**. The hub calls it to learn whether this device still holds
   its profile.

### 4.3 Put a profile on another device: link codes (K8b)

1. **From a device** `createLinkCode {}`: the device's profile. Limit `link_issue:<profile id>` (§6). The server draws
   10 characters (50 bits), stores the MAC, deletes the profile's live `device` code, and answers `201 {code,
   expiresAt}`. The code lives 10 minutes [v1 L390] and is shown once. The hub shows it with its link.
2. **From the owner** (recovery): `recover <username>` (§4.6) makes an `owner` code that lives 7 days `[A]`. The owner
   gives it to the person by a channel they trust.
3. **Redeem** `redeemLinkCode {code}` on the other device:
   1. The buckets of §4.1 step 4, taken first the same way, and given back when the code is live.
   2. In one transaction, consume atomically: `UPDATE link_codes SET consumed_at = now() WHERE code_mac = ANY($macs)
      AND consumed_at IS NULL AND expires_at > now() RETURNING profile_id`. No row → the points stay taken →
      `400 {error: "invalid_or_expired"}`.
   3. The device: a request with a valid device cookie switches that device to the profile (§4.4), also when it
      already holds it. Otherwise a new `devices` row. Either way, a new credential and cookie (§5).
   4. → `200 {profileId, username, avatar}`.
4. The device that issued the code keeps the profile (§2.1).
5. A lost answer is not replayed: the code is spent, and the player asks for a new one `[A]`.

### 4.4 Switch the profile of a device (K8b)

A device holding profile A takes profile B by an invite (§4.1), a link code (§4.3) or, later, a passkey (§4.7)
[ADR-0009 §7].

1. **Server**: in the transaction of the redemption, lock the device row, set `profile_id = B`, and store the hash of a
   new credential. The old credential stops working at once. A's rows are untouched: A's server data follows
   retention (§4.5) `[A]` [ADR-0009 §7].
2. **Device** (packet K5b): A's unpushed local saves are set aside, in the `setAside` store with reason
   `switched-profile`, and never pushed. Before the switch, the hub tells the player that A can come back only with a
   link code (until passkeys exist, every profile is in that case).
3. A device whose profile is deleted elsewhere, or whose row aged out, gets `404` from the resolver and from `getMe`.
   The hub then sets that profile's unpushed saves aside the same way and shows the entry flow `[A]`.

### 4.5 Delete a profile; retention (K8, K8b)

1. **By the player** `deleteMe {username}`: the typed username must equal the profile's, so a stray tap does not
   delete it `[A]`. Deleted at once [v1 L342] (Q-020 may add a delay). In one transaction: the id goes to
   `retired_ids`, `identity.profile_deleted` is written, then the profile row is deleted, and with it every device
   holding it, its link codes and its passkeys. The username is free again. → `204`, and the cookie is cleared
   **(K8b)**.
2. **Retention job** (daily, 03:15 UTC) **(K8)**:
   - profiles unused for 90 days [v1 L392], each with its `retired_ids` row and event, as in step 1;
   - devices unseen for 90 days (no event: no other module keys data by device);
   - invite and link codes past their retention (§3.3, §3.4) **(K8b)**.

### 4.6 Owner commands (K8b)

The owner's only tools until a console exists `[A]` [ADR-0009 §4]. A command-line entry point in `apps/api`
(`src/identity-cli.ts`, packet K8b), which the API image carries beside `migrate` (packet K9). It reads
`DATABASE_URL`, `TOHE_IDENTITY_CODE_KEY` and `TOHE_PLAYERS_ORIGIN` (for the links). Each command logs one line naming
what it did, never a code.

- **Where it runs** `[A]`: in production, interactively, by `kubectl exec -it` into the API pod; in dev, with
  `pnpm --filter @toheplay/api identity`. Never as a Job: a Job's output goes to the cluster's log pipeline, and a
  code must not.
- A command that makes a code prints it only when stdout is a terminal; otherwise it refuses and makes no code `[A]`.

| Command | Does |
| --- | --- |
| `invite create [--label <text>]` | Makes an invite code; prints its id, the link, and the expiry. The code is shown only here, once |
| `invite list` | Lists the codes not yet consumed, revoked or expired: id, label, created, expires |
| `invite revoke <id>` | Sets `revoked_at` on a live code |
| `recover <username>` | Makes an `owner` link code for that profile (§4.3 step 2); prints the link, the expiry and the profile's creation date (§2.2) |
| `signout <username>` | For a lost or stolen device `[A]`: in one transaction, deletes every device holding the profile, its live link codes and, after M0, its passkeys. The person then comes back with `recover` |
| `limits reset` | Deletes the rows of the redemption buckets (`redeem:%`), to let invited players in during an attack on the global bucket (§6) `[A]` |

### 4.7 Passkeys (after M0)

With `@simplewebauthn/server` (ADR-0004). The relying party id is the players' host; the expected origin is
`TOHE_PLAYERS_ORIGIN`. Discoverable credentials (`residentKey: "required"`), so signing in needs no username `[A]`;
`userVerification: "preferred"` `[A]`. The WebAuthn user handle is the profile's UUID bytes, never the username.
Function names are those of the library [T]; the packet that builds this checks them at the pinned version [U].

1. **Add a passkey** (a device holding the profile): `passkeyRegisterOptions {}` → options from
   `generateRegistrationOptions`, the challenge stored (§3.5) and bound to `__Host-tohe_pk`. Then `addPasskey
   {response}` → `verifyRegistrationResponse` with the stored challenge, consumed once → `201 {passkeyId}`.
2. **Sign in with a passkey** (any device): `passkeySignInOptions {}` → options from `generateAuthenticationOptions`
   with no allow list, the challenge bound to `__Host-tohe_pk`. Limit: the global `passkey_challenge` bucket (§6).
   Then `signInWithPasskey {response}` → find the passkey by credential id, `verifyAuthenticationResponse`, check and
   store the sign count, consume the challenge. On success the device takes that profile (§4.4), with a new
   credential. Any failure → `400 {error: "invalid_passkey"}`.
3. **Remove a passkey** (a device holding the profile): `removePasskey {passkeyId}` → `204`. The last one may go: link
   codes still work.
4. `getMe` then also answers `hasPasskey`, so the hub knows whether to warn before a switch (§4.4 step 2).

## 5. Device credential and cookies

### 5.1 Token format

- The device credential is 32 bytes from `crypto.randomBytes`, sent as base64url (43 characters). 256 bits ≥ the 128
  bits ASVS V7.2.3 asks for [V]. It is the player's session: opaque, checked on the server on every request, stored
  only as SHA-256 (§3). JWTs are never used (ADR-0004) **(K8)**.
- A new credential is issued whenever a device takes a profile (§4.1, §4.3, §4.4, §4.7). The server never adopts a
  credential the client brings (ASVS V7.2.4) **(K8b)**.

### 5.2 Cookies

Every cookie: `__Host-` prefix (so `Secure`, `Path=/`, no `Domain`: bound to one host), `HttpOnly`, `SameSite=Lax`
(ADR-0004; ASVS V3.3.1–V3.3.4) [V]. There is no other way to set a cookie in the API **(K8)**.

| Cookie | Host | Holds | Max-Age |
| --- | --- | --- | --- |
| `__Host-tohe_dev` **(K8)** | Players' host | Device credential | 90 days, renewed with `last_seen_at` [v1 L392] |
| `__Host-tohe_pk` **(after M0)** | Players' host | Passkey challenge binding | 5 minutes; cleared when the ceremony ends |

- **The API reads only `__Host-` cookies and ignores every other cookie** **(K8b)**. A game on its own origin under the
  players' domain can set a plain cookie for that domain, but no subdomain can set or replace a `__Host-` cookie. This
  is condition 2 of [ADR-0008](../decisions/0008-one-origin-per-game.md) §6; T-19 proves it. What a game can still do
  is TH-37.
- The games service sets no cookie (ADR-0002, rule 3; ADR-0008). Browsers do send it any cookie scoped to the
  players' domain, such as one a game set; it reads none.
- Console and Studio cookies come with their identities (Q-016).
- **Local dev and device testing run over HTTPS** with a locally trusted certificate authority (K2). The cookie rules
  are the same in every environment, with no dev-only relaxation.

### 5.3 CSRF and origin checks

ASVS V3.5.1–V3.5.3 [V]. Applied by the platform to every request under `/api` **(K8)**:

1. Every state change is a `POST`; a `GET` never changes state.
2. Every `POST` must carry `Content-Type: application/json`, which a cross-site form cannot send without a CORS
   preflight; the API answers no CORS preflight.
3. Every `POST` must carry an `Origin` equal to the players' origin, and, when present, `Sec-Fetch-Site: same-origin`.
   Otherwise `403 {error: "forbidden"}`. The origin is configured (`TOHE_PLAYERS_ORIGIN`, a chart value, ADR-0005),
   never derived from the request's `Host` header.
4. `SameSite=Lax` is a third layer against other sites only. A game's origin is on the same site as the players'
   host, so `SameSite` does not stop a request from a game; checks 2 and 3 do.
5. `/ws` (realtime rooms, later) is outside `/api`, so these checks do not cover it. Its upgrade request needs its own
   check of `Origin`, built with the rooms.

Bookkeeping is not a state change in this sense: any request with a valid device, a `GET` included, may update
`last_seen_at` or `last_used_at` (at most once per 24 h) and renew the cookie's Max-Age (§4.2). It changes nothing a
player can see.

### 5.4 Expiry

- **Idle**: 90 days. A device unseen for 90 days is deleted, and its cookie expires with it.
- **Absolute**: none. A device is the only way back to a profile without a passkey, so an absolute limit would force
  every player through the owner every so often. Recorded as a deviation in §9.2 `[A]`.
- **Revocation**: deleting the device row ends it at once (§4.5, `signout` in §4.6, a switch in §4.4).

## 6. Rate limits

`rate-limiter-flexible`'s Postgres store on the API's pool (ADR-0004), one table (§3.6).

**No limit keys on an IP address, and the API reads no client address** [ADR-0009 §4] **(K8b)**. The per-IP limit on
device creation and the reading of `X-Forwarded-For` are removed. The redemption buckets are global, plus one per
device for a request that carries a valid device cookie.

| Limit | Key | Points / window | On hit |
| --- | --- | --- | --- |
| Redemptions, all requests **(K8b)** | `redeem:global` | 30 / 600 s `[A]`. One point taken by every invite or link redemption and every `checkUsername`, before the code is looked up; given back when the code is live or the replay valid | Every redemption and check answers `429 {error: "try_later", retryAfter}` without checking the code, until the window ends |
| Redemptions, one device **(K8b)** | `redeem:dev:<device id>` | 10 / 600 s `[A]`, only when the request has a valid device; taken before the global point, given back the same way | `429` for that device, without spending a global point |
| Username checks per invite **(K8b)** | `username_check:<invite id>` | 30 / 600 s `[A]`; `checkUsername` and each `username_taken` | `429` |
| Link codes issued per profile **(K8b)** | `link_issue:<profile id>` | 10 / 3600 s `[A]` | `429` |
| Save pushes **(K8)** | `save_push:<profile id>` | 60 / 600 s `[A]` ([K11](../plans/m0-walking-skeleton/packets/k11-save-sync.md) V6); used by `saves` through `IdentityModule.limitSavePush` ([save sync](contracts/save-sync.md)) | `429 {error: "try_later", retryAfter}` with `Retry-After` |
| Passkey challenges **(after M0)** | `passkey_challenge:global` | 120 / 600 s `[A]` | `429` |

- **Take first, give back on success.** A point is consumed before the code is looked up. The consume is one atomic
  statement in the limiter's store, so concurrent requests cannot all pass on one remaining point: the bound holds
  under concurrency. A live code or a valid replay rewards the point back; a wrong code keeps it spent.
- **What the global bucket buys.** At most 30 code checks per 10 minutes reach a wrong code, so at most 4,320 failed
  guesses a day. Against 100 live link codes of 50 bits, that is about a 4 × 10⁻¹⁰ chance a day of hitting one;
  against invite codes of 100 bits, none worth counting.
- **The per-device bucket** does nothing against an attacker, who sends no cookie. It keeps one device with a profile
  (a player mistyping a link code, a looping bug) from spending the global points alone.
- **The accepted risk** (TH-36). An attacker who keeps sending wrong codes keeps the global bucket empty, and then
  nobody can redeem anything, the owner's recovery codes included, for as long as they keep sending. Devices that
  already hold a profile play and sync on. The owner's lever is `limits reset` (§4.6), which buys one window.
  Accepted for a private group, where an entry can wait (ADR-0009 §4) `[A]`. The `429` answers show in the API's
  logs.
- **Store failure**: if the limiter cannot reach Postgres, routes that need it fail closed with `503 {error:
  "unavailable"}` **(K8)**.

## 7. What a player can learn

- **Usernames exist** (accepted, ADR-0009 §8). `checkUsername` and `username_taken` tell an invited person whether a
  username is in use. Both need a live invite code and spend that code's own bucket. No route lists usernames.
- **Codes**: a wrong, expired, consumed or revoked code gets the same `400 {error: "invalid_or_expired"}`. A code's
  owner or profile is never named before it is redeemed.
- **Profiles**: another profile's id answers `404 {error: "not_found"}`, the same as a missing one [v1 L401].

## 8. Threat model (STRIDE)

Assets: A1 a profile and its saves; A2 device credentials; A3 invite and link codes; A4 the set of usernames; A5
stored secrets and the code key; A6 the owner's commands.

| # | STRIDE | Asset | Threat | Mitigation | Test |
| --- | --- | --- | --- | --- | --- |
| TH-09 | Spoofing | A2 | Credential fixation: a credential known to an attacker still works after a profile change | A new credential every time a device takes a profile; a client-supplied credential is never adopted (§5.1) | T-17 |
| TH-10 | Spoofing | A1 | Cross-site request forgery, including a bypass of the origin check | `POST` only, JSON content type, exact `Origin`, `Sec-Fetch-Site`, `SameSite=Lax` (§5.3) | T-12 |
| TH-13 | Tampering | A1 | Acting as another profile by sending its id | The resolver checks the device's profile on every request; a mismatch is `not_found` (§4.2) | T-03, T-04 |
| TH-15 | Tampering | A1, A3 | Races: one code redeemed twice, one username taken twice, a switch racing a delete | Atomic consume with `RETURNING`; a unique index on `username`; the device row locked in a switch (§4.1, §4.3, §4.4) | T-14, T-15, T-16 |
| TH-18 | Information disclosure | A5 | A database dump yields usable secrets | Hashed credentials, codes as keyed MACs, the key outside the database (§3) | T-91 |
| TH-22 | Denial of service | A1 | Flooding profile and device rows | Only an invite code creates a profile; a device row exists only with a profile; 90-day retention (§3.1, §4.1) | T-13 |
| TH-24 | Elevation of privilege | A1 | Access that outlives a deletion | Devices deleted with their profile in one transaction; the deletion event makes other modules drop the data (§3.7, §4.5) | T-06, T-34 |
| TH-31 | Tampering | A1 | Claiming a profile by redeeming with its id | A redemption never re-owns a row: an existing or retired id is `409` (§4.1 step 5.3) | T-11 |
| TH-33 | Spoofing | A2 | A dev-only cookie relaxation that leaks into production | HTTPS everywhere, the same cookie rules in every environment (§5.2) | T-12 |
| TH-34 | Spoofing | A1, A3 | Guessing invite or link codes, with no IP limits | 100-bit and 50-bit codes, single use, short expiry; the global and per-device failure buckets, checked before the code (§6) | T-14, T-16, T-18 |
| TH-35 | Information disclosure | A4 | An invited person learns which usernames exist | Accepted (ADR-0009). Only with a live invite code, within its bucket; no listing (§7) | T-15 |
| TH-36 | Denial of service | A3 | An attacker keeps the global bucket empty: no invite, link or recovery code can be redeemed for as long as they keep sending | Accepted (§6). Devices with a profile keep playing; the owner's `limits reset` buys a window; the hub stops checking a username after a dead code (packet K5b) | T-18, T-35 |
| TH-37 | Spoofing, denial of service | A2 | A game's origin under the players' domain (ADR-0008) tosses cookies at the players' host, or sets so many cookies on the shared domain that the browser evicts `__Host-tohe_dev` from its jar `[A]` (not re-checked); that device then needs a link code or the owner. If the players' host is itself a subdomain, games also share the registrable domain with the owner's other services | The API reads only `__Host-` cookies (§5.2), which no game can set or replace. Against eviction: the conformance kit fails a game that writes a cookie, and only reviewed first-party games are served (Q-010) | T-19 |
| TH-38 | Spoofing | A1 | A lost or stolen device keeps the profile | The owner's `signout` (devices, live link codes, passkeys) and `recover` (§4.6); no self-service device list at M0 (§9.2, V7.5.2) | T-35 |
| TH-39 | Information disclosure | A3 | A code leaks through a URL: history, `Referer`, logs | Codes travel in the URL fragment, which reaches no server (§4); the hub strips it at once and sets `<meta name="referrer" content="no-referrer">` (packet K5b), the edge sends `Referrer-Policy: no-referrer` on `/play` (packet K9); the redemption nonce travels only in bodies; single use and short expiry | K5b's tests |
| TH-41 | Spoofing | A1 | A freed username is taken by someone else, who passes for its old holder | Accepted `[A]` (§2.2); `recover` shows the profile's creation date | — |
| TH-40 | Elevation of privilege, information disclosure | A6 | Someone runs the owner's commands, or a code they print reaches a log | They need the database and the code key, which is access to production already. Codes print only to a terminal, by `kubectl exec -it`, never from a Job (§4.6) | T-35 |

## 9. OWASP ASVS checklist

- **Version**: OWASP ASVS **5.0.0** (30 May 2025), the latest on [asvs.owasp.org](https://asvs.owasp.org/) on
  2026-12-07 [V]. Requirement text and levels come from the
  [5.0.0 CSV](https://github.com/OWASP/ASVS/raw/v5.0.0/5.0/docs_en/OWASP_Application_Security_Verification_Standard_5.0.0_en.csv)
  [V]. Authentication is **V6**, session management **V7**.
- Level 2 means every L1 and L2 requirement. Requirements about features this model does not have (passwords, OAuth,
  SAML, phone codes) are `N/A`. Passkey rows are added with passkeys.
- **Status**: `Design` (met by the section named), `Test` (proved by the test named), `N/A` (with why), `Partial`
  (met with a stated deviation), `Gap` (not met; accepted for now).

### 9.1 V6 Authentication

| Req | L | Requirement (short) | Status |
| --- | --- | --- | --- |
| 6.1.1 | 1 | Rate limiting and anti-automation documented, avoiding malicious lockout | Partial: §6. Emptying the global bucket is an accepted denial of entry (TH-36); no lockout of a profile exists. Test T-18 |
| 6.1.3 | 2 | All authentication pathways documented with their strength | Design §2.3 |
| 6.2.x | 1–2 | Password rules | N/A: no passwords (ADR-0009 §6) |
| 6.3.1 | 1 | Stuffing and brute-force controls as documented | Design §6; Test T-18 |
| 6.3.2 | 1 | No default accounts | Design: profiles come only from invite codes; the owner has no profile by default |
| 6.3.3 | 2 | MFA, or a combination of single factors | Gap, accepted: at M0 the device credential is the only factor. Passkeys, after M0, add another way in, not a second factor (ADR-0009) |
| 6.3.4 | 2 | No undocumented pathways; consistent strength | Design §2.3; Test T-92 |
| 6.4.1 | 1 | Initial secrets random and short-lived | Partial: invite codes are random and single use, but live 7 days `[A]` so a friend has time to open them (§3.3) |
| 6.4.2 | 1 | No hints or secret questions | Design: none exist |
| 6.5.1 | 2 | Lookup and out-of-band secrets usable once | Design §4.1, §4.3; Test T-14, T-16 |
| 6.5.2 | 2 | Low-entropy lookup secrets hashed | Design §3: codes stored as keyed MACs |
| 6.5.3 | 2 | Codes from a CSPRNG | Design §3, §5.1 (`node:crypto`) |
| 6.5.4 | 2 | Out-of-band codes ≥ 20 bits | Design: 50 and 100 bits (§3) |
| 6.5.5 | 2 | Out-of-band codes live ≤ 10 minutes | Partial: a device's link code lives 10 minutes; an owner's recovery code 7 days `[A]`, delivered by the owner in person or by a trusted channel (§4.3) |
| 6.6.x | 2 | Phone codes | N/A: no phone channel |
| 6.8.x | 2 | Identity providers | N/A: no OAuth, OIDC or SAML (ADR-0009 §6) |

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
| 7.4.1 | 1 | Terminated sessions unusable | Design §4.4, §4.5; Test T-17, T-34 |
| 7.4.2 | 1 | Sessions end when an account is disabled or deleted | Design §4.5; Test T-34 |
| 7.4.4 | 2 | Visible logout | N/A at M0: a device leaves a profile only by switching or deleting it |
| 7.4.5 | 2 | Admins end sessions of a user | Design §4.6 (`signout`); Test T-35 |
| 7.5.2 | 2 | Users see and end their sessions | Gap at M0: no device list; the owner's `signout` covers a lost device `[A]` |

### 9.3 Related requirements outside V6 and V7

| Req | L | Requirement (short) | Status |
| --- | --- | --- | --- |
| 3.3.1–3.3.4 | 1–2 | `Secure`, `__Host-`, `SameSite`, `HttpOnly` | Design §5.2; Test T-12, T-19 |
| 3.5.1–3.5.3 | 1 | CSRF defences, non-safe methods | Design §5.3; Test T-12 |
| 3.5.4 | 2 | Separate applications on separate hosts | Design §5.2 (players' host, one host per game) |

## 10. Test plan

- **Unit**: pure functions, no database (Vitest).
- **Integration**: the `identity` module against a throwaway Postgres from Testcontainers (ADR-0006), through its HTTP
  routes, with a fake clock and a recording outbox subscriber. Never the owner's databases.
- Names are the Vitest `describe › it` strings. IDs of removed tests are not reused.

| ID | Level | Test | Proves |
| --- | --- | --- | --- |
| T-03 **(K8)** | Integration | `identity.int › answers not_found for another profile's id` | TH-13 |
| T-04 **(K8)** | Integration | `identity.int › answers not_found without a device cookie or with a forged one` | TH-13 |
| T-06 **(K8)** | Integration | `identity.int › retention deletes profiles unused and devices unseen for 90 days, retires the profile ids and emits identity.profile_deleted for each; a profile used only through the resolver survives` | §4.5, TH-24 |
| T-11 **(K8b)** | Integration | `invites.int › a redemption with an existing or retired profile id answers 409 profile_id_taken, keeps the code live and re-owns nothing` | §4.1, TH-31 |
| T-12 **(K8)** | Integration | `identity.int › __Host-tohe_dev has Secure, HttpOnly, SameSite=Lax, Path=/ and no Domain; POSTs without JSON, with another Origin or with cross-site Sec-Fetch-Site answer 403` | §5.2, §5.3, TH-10, TH-33 |
| T-13 **(K8b)** | Integration | `invites.int › a redemption creates the profile and its device and sets the cookie; a replay with the same nonce within 10 minutes gives the same device row a new credential and adds no row; a wrong nonce, a later replay or a device that moved on fails` | §4.1, TH-22 |
| T-14 **(K8b)** | Integration | `invites.int › a code is single use; of two concurrent redeems exactly one wins; expired, revoked and wrong codes answer the same 400` | §4.1, TH-15, TH-34 |
| T-15 **(K8b)** | Integration | `usernames.int › refuses usernames outside the pattern and non-ASCII look-alikes, stores lower case, keeps one owner under concurrent redeems; checkUsername needs a live invite and stops at its bucket` | §2.2, §4.1, TH-15, TH-35 |
| T-16 **(K8b)** | Integration | `link-codes.int › a device code lives 10 minutes and an owner code 7 days; a new code replaces the live one; redeeming puts the profile on the device and leaves the issuer holding it; single use under concurrency` | §4.3, TH-15, TH-34 |
| T-17 **(K8b)** | Integration | `link-codes.int › a device holding A that redeems B holds only B, with a new credential; the old credential answers not_found; A is unchanged` | §4.4, §5.1, TH-09 |
| T-18 **(K8b)** | Integration | `rate-limits.int › of 50 concurrent wrong redemptions at most 30 reach the code check; then every redemption answers 429 before the code is checked; a live code gives its point back; a device stops at 10 without spending global points; X-Forwarded-For changes nothing` | §6, TH-34, TH-36 |
| T-19 **(K8b)** | Integration and unit | `cookies.int › a valid credential in a cookie without the __Host- prefix is ignored`; `cookie-guard › cookies › no code outside platform/http.ts reads a cookie` | §5.2, TH-37 |
| T-34 **(K8b)** | Integration | `me.int › getMe answers the device's profile; deleteMe needs the username, retires the id, frees the username, deletes the devices, emits identity.profile_deleted and clears the cookie` | §4.2, §4.5, TH-24 |
| T-35 **(K8b)** | Integration | `owner-cli.int › invite create, list and revoke; recover makes a 7-day link code; signout deletes every device and live link code of the profile; limits reset empties the redemption buckets; a command that makes a code refuses without a terminal; no log line holds a code` | §4.6, TH-36, TH-38, TH-40 |
| T-65 **(K8)** | Integration | `rate-limits.int › routes that need the limiter answer 503 when its store is unreachable` | §6 |
| T-91 **(K8b)** | Integration | `storage.int › after every flow runs, no identity table holds a plaintext credential or code, and no column or limiter key holds an IP address` | §3, §6, TH-18 |
| T-92 **(K8b)** | Integration | `routes.int › the identity route table equals the M0 flows of §4.1 to §4.5; nothing else is mounted` | V6.3.4 |
| T-37 **(after M0)** | Integration | `passkeys.int › add, sign in and remove; a sign-in switches the device and issues a new credential; a challenge is single use and bound to its cookie` | §4.7 |

## 11. Libraries

Exactly the set of ADR-0004 that this model uses. Any other dependency is a T3 change (ADR-0006).

| Package | Used for here |
| --- | --- |
| `rate-limiter-flexible` | Every limiter of §6, on its Postgres store **(K8)** |
| `@simplewebauthn/server` | Passkeys (§4.7) **(after M0)** |
| `node:crypto`, `Buffer` | `randomBytes`, `randomInt`, `randomUUID`, SHA-256, HMAC-SHA-256, base64url |

ADR-0004's `openid-client`, `jose`, `otplib` and `argon2` have no use in this model. Database access is Kysely
(ADR-0003).

## 12. Open questions

Each is an entry in [questions.md](../questions.md). Until one is answered, the spec keeps the default named.

| Question | Blocks | Default until answered |
| --- | --- | --- |
| Q-016: Staff and Studio identities | Console and Studio sign-in | The owner acts through the commands of §4.6 |
| Q-020: The 7 days before an account is deleted (here: whether a profile's deletion waits) | §4.5 | A profile is deleted at once |

Q-004, Q-011, Q-012, Q-013, Q-014, Q-015, Q-017, Q-018, Q-019 and Q-021 are resolved by
[ADR-0009](../decisions/0009-private-app-for-friends.md).

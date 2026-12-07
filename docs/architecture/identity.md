---
id: ARCH-identity
title: Identity: model, flows, sessions and threat model
status: proposed
date: 2026-12-07
sources:
  - archive/v1/tohe-PRD.md
  - docs/decisions/0004-identity-own-module.md
  - docs/research/2026-12-07-auth-options.md
  - docs/architecture/overview.md
  - https://asvs.owasp.org/ (OWASP ASVS 5.0.0, read 2026-12-07)
  - https://github.com/OWASP/ASVS/raw/v5.0.0/5.0/docs_en/OWASP_Application_Security_Verification_Standard_5.0.0_en.csv
  - https://pages.nist.gov/800-63-4/sp800-63b.html (read 2026-12-07)
  - https://en.wikipedia.org/wiki/Damm_algorithm
  - https://github.com/panva/openid-client/blob/main/README.md (read 2026-12-07)
---

# Identity: model, flows, sessions and threat model

The spec the `identity` module in `apps/api` is built and tested against (ADR-0004). It describes the target. Status
and order live in [the M0 plan](../plans/m0-walking-skeleton/plan.md), never here.

## 1. Scope and status

- **The model is taken from v1** ([v1 PRD](../../archive/v1/tohe-PRD.md) §3, §6, §7, §12, §13) and is subject to P1.
  P1 may cut parts; the data model is laid out so that what M0 builds does not have to be redone.
- **M0 builds only device profiles**: §3.1 (`devices`), §3.3 (`profiles`, device-owned rows only), flow §4.1, the
  device cookie (§5.2), the per-IP limit on device creation (§6) and tests T-01 to T-04, T-06 and T-08. Everything
  else is specified now and built later, one PR per step (ADR-0004, guardrail 4): the move into an account (T-05) comes
  with email-code accounts, the transfer code (T-07) when P1 keeps it. Sections and rows built in M0 carry **[M0]**.
- **Tags used on every rule:**

| Tag | Meaning |
| --- | --- |
| `[v1 Lnnn]` | Rule taken from the v1 PRD, `archive/v1/tohe-PRD.md`, line nnn |
| `[new]` | Rule added by this spec; not in v1. The owner reads every one (T3) |
| `[A]` | Assumption: an interpretation where v1 is unclear and no open question blocks it |
| `[V]` | Fact read on an official web page or file, URL in the front-matter or inline |
| `[T]` | Model knowledge, not re-checked |
| `[U]` | Could not be verified; the first code packet that relies on it checks it |

- Where v1 is unclear and the answer is a business rule, this spec does not choose: it links an open question in
  [questions.md](../questions.md).
- **Mechanics.** Table and column layouts (§3), request and response shapes, and the untagged steps of a flow are the
  `[new]` mechanics of the tagged rule they serve. A step that adds a rule of its own carries its own tag.

### 1.1 Departures from v1

| # | v1 | This spec | Why |
| --- | --- | --- | --- |
| D1 | Email code valid 15 min [v1 L383] | Valid **10 min** [new] | OWASP ASVS 5.0 V6.5.5 (L2): out-of-band codes live at most 10 minutes [V] |
| D2 | Player session 90 days sliding, no absolute limit stated [v1 L370] | 90 days sliding **plus a 365-day absolute limit** [new] | ASVS V7.3.2 (L2) requires an absolute maximum lifetime [V] |
| D3 | Console and Studio: 12 h, not sliding [v1 L372]; no idle limit stated | 12 h absolute **plus a 30-minute idle limit** [new] | ASVS V7.3.1 (L2) requires an inactivity timeout; NIST SP 800-63B-4 says the AAL2 inactivity timeout SHOULD be at most 1 hour [V] |
| D4 | Security stamp checked every 5 minutes [v1 L370] | Checked **on every request**; 5 minutes stays as the ceiling for any future cache [new] | The session row is read on every request anyway (§5.4), so the check is free and stricter |

Everything else marked `[new]` fills a gap v1 leaves open (a format, a key, a lifetime nobody stated); it does not
contradict a v1 rule.

## 2. Concepts

### 2.1 Actors and objects

| Concept | Definition | Rules |
| --- | --- | --- |
| **Device** **[M0]** | One browser or installed app, known by a random credential in a cookie (§5.2) | Unseen devices are deleted after 90 days [v1 L392] |
| **Device profile** **[M0]** | A player profile owned by a device, not an account. No email, no public ID, no public board, no age [v1 L126] | At most 5 per device [v1 L126, L392]. Unused ones are deleted after 90 days [v1 L392]. Results never reach public boards [v1 L405]. It can move into an account **keeping its id** [v1 L126, L339], or to another device with a transfer code [v1 L339] |
| **Account** | A person who signs in. One verified email that nobody else sees [v1 L127, L402] | Owns 1–5 player profiles; the first is created with the account; the last cannot be removed [v1 L127] |
| **Player profile** | One player: a free, non-unique name of at most 64 characters, an avatar, an optional PIN. Saves and scores belong to the profile [v1 L128] | Renames: 5 per 24 h, moderators unlimited [v1 L391]. Offensive names refused [v1 L338] |
| **Public ID** | 12 digits with a check digit, shown as `1234 5678 9012`; never changes; an address, not a secret and not a way to sign in [v1 L129] | Only account-owned profiles have one [v1 L126, L129]. Never reused [new] |
| **Child profile** | A profile with an age band, never an account; the account owner acts as parent [v1 L130, L350–363] | **Open: Q-011.** The data model reserves a nullable `age_band` column and nothing else |
| **Agent** | A named, token-holding automated user with closed scopes [v1 L135, L668–677] | §4.11 |
| **Staff, Studio member** | Platform roles in the console; contributor and reviewer roles in the Studio [v1 L133–134, L685] | Roles belong to the console and Studio modules (later). Whether staff are ordinary accounts: **open, Q-016** |

The telemetry device id, renewed every 30 days [v1 L713], is a different thing from the device credential here and is
not owned by `identity`.

### 2.2 Public ID algorithm [new]

v1 fixes the shape (12 digits, a check digit, grouped 4-4-4) [v1 L129] but not the algorithm.

1. Draw 11 digits with `crypto.randomInt`: the first in 1–9, the other ten in 0–9. Random, not sequential, so an ID
   does not reveal how many profiles exist.
2. Append one **Damm** check digit over those 11 digits. Damm detects every single-digit error and every adjacent
   transposition [V] (Wikipedia, front-matter).
   - Table (row = interim digit, column = next digit), starting from interim 0:

     ```text
         0 1 2 3 4 5 6 7 8 9
     0:  0 3 1 7 5 9 8 6 4 2
     1:  7 0 9 2 1 5 4 8 6 3
     2:  4 2 0 6 8 7 1 3 5 9
     3:  1 7 5 0 9 8 3 4 2 6
     4:  6 1 2 3 0 4 5 9 7 8
     5:  3 6 7 4 2 0 9 5 8 1
     6:  5 8 6 9 7 2 0 1 3 4
     7:  8 9 4 5 3 6 2 0 1 7
     8:  9 4 3 8 6 1 7 2 0 5
     9:  2 5 8 1 4 3 6 7 9 0
     ```

   - The check digit is the final interim digit. Running the full 12 digits through the table gives 0 for a valid ID.
   - Checked locally on 2026-12-07: `572` gives check digit 4 (the published example), `12345678901` gives `8`, and all
     2,358,126 single-digit and adjacent-swap mutations of 20,000 random IDs were detected.
3. Insert; on a unique-index conflict draw again (at most 5 tries, then fail loudly). The space is 9 × 10¹⁰.
4. Input accepts digits with any spaces or dashes; it strips them, then checks length 12 and the check digit before
   any database read. A wrong check digit answers like an unknown ID (§7).

### 2.3 Identity levels

| Level | Who satisfies it | Source |
| --- | --- | --- |
| `any` | Anyone, no profile needed | [v1 L138] |
| `named` | Any profile with a name others see: a device profile or an account profile | [v1 L138, L1034–1035] |
| `account` | A profile owned by a signed-in account | [v1 L138] |

- The order is `any` < `named` < `account`. The highest level asked for by the game, the feature or the link wins
  [v1 L138–139].
- `identity` exposes one check, `requireLevel(request, level)`, returning `ok` or `upgrade_needed` with the missing
  level [new]. Callers never inspect identity tables (ADR-0002, rule 1).

### 2.4 Ways in

ASVS V6.1.3 and V6.3.4 ask for every authentication pathway to be listed [V]. These are all of them; there is no
other.

| Way in | Surface | Proves | Section |
| --- | --- | --- | --- |
| Device credential [new] | Players' host | Possession of the device cookie | §4.1 |
| Email code | Players' host | Control of the email address | §4.3 |
| Password | Players' host; console and Studio (with TOTP) | Knowledge of the password | §4.4, §4.9 |
| OAuth / OIDC link | Players' host | Control of the provider identity (issuer, subject) | §4.6 |
| Transfer code [v1 L339] | Players' host | Possession of a code shown on the other device; moves one device profile, opens no session | §4.2 |
| Agent token | Studio API (later) | Possession of the token; never a session | §4.11 |

## 3. Data model

All tables live in the Postgres schema `identity`, accessed with Kysely (ADR-0003). No other module reads them
(ADR-0002, rule 1). Other modules learn about changes through outbox events (§3.10). Types are Postgres types.
`now()` is the database clock.

**Secrets at rest [new].** Only derived values are stored for tokens, codes and PINs:

| Secret | Entropy | Stored as | Why |
| --- | --- | --- | --- |
| Device credential, session token, agent token, OAuth state, OAuth binding token | 256 bits from `crypto.randomBytes(32)` | SHA-256, `bytea` (32 bytes) | ≥ 112 bits, so a plain hash is enough (ASVS V6.5.2) [V] |
| Email code (6 digits), transfer code (8 characters) | 20 and 40 bits | HMAC-SHA-256 under the server key `IDENTITY_CODE_KEY`, over `purpose ‖ attempt id ‖ code` | Short codes must not be brute-forced from a database dump; the key never sits in the database |
| Manage PIN (6 digits), profile PIN (4 digits) | 20 and 13 bits | Argon2id over `HMAC-SHA-256(IDENTITY_PIN_KEY, owner id ‖ PIN)` | Argon2id is the password hash (ASVS V11.4.2); the keyed pre-hash stops an offline search of the tiny PIN space from a dump alone |
| Password | User-chosen | Argon2id PHC string from `argon2` | ASVS V11.4.2 [V]; OWASP ranks Argon2id first [T] |
| TOTP seed | 160 bits | AES-256-GCM ciphertext under `IDENTITY_TOTP_KEY` | A TOTP seed must be recoverable to verify, so it cannot be hashed |
| PKCE `code_verifier` | 256 bits | Plain, for at most 10 minutes, then deleted | It must be sent to the token endpoint; it is useless without the authorization code |

- Keys come from Kubernetes Secrets by reference (ADR-0005), 32 random bytes each. Every MAC and ciphertext row
  carries a `key_id smallint`, so a key can be rotated without breaking live rows [new].
- Lookups by a token use its hash on a unique index; the comparison happens in the index, so a timing difference
  reveals nothing about the secret [new]. MAC comparisons outside an index use `crypto.timingSafeEqual` [new].

### 3.1 `devices` [M0]

| Column | Type | Notes |
| --- | --- | --- |
| `id` | `uuid` PK | `crypto.randomUUID()` |
| `credential_hash` | `bytea` NOT NULL UNIQUE | SHA-256 of the device credential (§5.2) |
| `created_at` | `timestamptz` NOT NULL | |
| `last_seen_at` | `timestamptz` NOT NULL | Updated at most once per 24 h per device [new] |

- Index: `(last_seen_at)` for the retention job.
- Retention: deleted with its profiles when `last_seen_at` is older than 90 days [v1 L392]. Deleting a device deletes
  every session row created on it (`sessions.device_id` ON DELETE CASCADE) [new].
- No user agent, IP or fingerprint is stored [new]; v1 keeps device data technical only [v1 L709].

### 3.2 `accounts`

| Column | Type | Notes |
| --- | --- | --- |
| `id` | `uuid` PK | |
| `email` | `text` NOT NULL | As verified; shown only to the owner [v1 L127, L402] |
| `email_key` | `text` NOT NULL UNIQUE | Normalised: trimmed, lower-cased, at most 254 characters. No provider-specific rewriting (no dot stripping) [new] |
| `password_hash` | `text` NULL | Argon2id PHC string; NULL when no password is set [v1 L321] |
| `manage_pin_hash` | `text` NULL | §3 table above [v1 L352] |
| `security_stamp` | `bytea` NOT NULL | 16 random bytes; replaced on every event in §4.10 [v1 L370–371] |
| `status` | `text` NOT NULL | `active`, `suspended`, `deletion_requested` (CHECK) [v1 L343, L403] |
| `deletion_due_at` | `timestamptz` NULL | Request time + 7 days [v1 L343] |
| `age_confirmed_at` | `timestamptz` NOT NULL | The sign-up confirmation that the player is 16 or older [v1 L319]. How age is checked: Q-011 |
| `terms_version` | `text` NOT NULL | Accepted version; a newer version is asked again [v1 L319–320] |
| `terms_accepted_at` | `timestamptz` NOT NULL | |
| `created_at`, `updated_at` | `timestamptz` NOT NULL | |

- Retention: until deleted (§4.12). The row and everything it owns go together [v1 L344].

### 3.3 `profiles` [M0]

One table for device profiles and account profiles, so that a move into an account is an `UPDATE` of the owner and the
id never changes [v1 L126, L339].

| Column | Type | Notes |
| --- | --- | --- |
| `id` | `uuid` PK | Never changes, whoever owns the row [v1 L126] |
| `device_id` | `uuid` NULL FK → `devices` ON DELETE CASCADE | Set for a device profile |
| `account_id` | `uuid` NULL FK → `accounts` ON DELETE CASCADE | Set for an account profile |
| `public_id` | `char(12)` NULL UNIQUE | §2.2; set when the row first belongs to an account [v1 L126, L129] |
| `name` | `text` NOT NULL | 1–64 characters [v1 L128], name filter [v1 L338] |
| `avatar` | `text` NOT NULL | An avatar key from a closed set [A] |
| `pin_hash` | `text` NULL | Profile PIN, 4 digits [v1 L128, L387]; its role is Q-017 |
| `age_band` | `text` NULL | Reserved for child profiles, Q-011 |
| `created_at`, `last_used_at` | `timestamptz` NOT NULL | `last_used_at` updated at most once per 24 h [new] |

- CHECK: exactly one of `device_id`, `account_id` is set [new].
- CHECK: `public_id IS NULL OR account_id IS NOT NULL`, and `account_id IS NULL OR public_id IS NOT NULL` [new].
- Indexes: `(device_id)`, `(account_id)`, `(last_used_at) WHERE device_id IS NOT NULL` for retention.
- The 5-profile caps [v1 L127, L392] are enforced in the transaction that adds a row: `SELECT … FOR UPDATE` on the
  owning `devices` or `accounts` row, then count [new]. A unique or check constraint cannot count rows.
- Retention: device profiles unused for 90 days are deleted [v1 L392]; account profiles live until deleted [v1 L342].
- **Re-owning, not copying** [new]: moving a device profile into an account runs, in one transaction,
  `UPDATE profiles SET device_id = NULL, account_id = $account, public_id = $new_public_id WHERE id = $id`. Other
  modules key their data by `profiles.id` and need no change.

### 3.4 `profile_aliases`

A merged profile id stays reachable as an alias [v1 L340].

| Column | Type | Notes |
| --- | --- | --- |
| `alias_id` | `uuid` PK | The id of the profile that was merged away; never reused |
| `profile_id` | `uuid` NOT NULL FK → `profiles` ON DELETE CASCADE | The surviving profile |
| `merged_at` | `timestamptz` NOT NULL | |

- `identity` exposes `resolveProfileId(id)`: a live profile id resolves to itself; an alias resolves to its profile;
  an alias of an alias is flattened at merge time, so resolution is one lookup [new].
- When a merge happens, and how saves and scores of the two profiles combine, is Q-018.

### 3.5 `sessions`

| Column | Type | Notes |
| --- | --- | --- |
| `id` | `uuid` PK | Stable across token rotation; used in audit and in the session list |
| `token_hash` | `bytea` NOT NULL UNIQUE | SHA-256 of the current token |
| `surface` | `text` NOT NULL | `play`, `console`, `studio` (CHECK) |
| `account_id` | `uuid` NOT NULL FK → `accounts` ON DELETE CASCADE | |
| `device_id` | `uuid` NULL FK → `devices` ON DELETE CASCADE | The device it was created on (`play` only) |
| `state` | `text` NOT NULL | `pending_totp` or `active` (CHECK) [new] |
| `stamp` | `bytea` NOT NULL | The account's `security_stamp` when issued |
| `created_at`, `last_seen_at` | `timestamptz` NOT NULL | |
| `idle_expires_at` | `timestamptz` NOT NULL | Sliding for `play` only |
| `absolute_expires_at` | `timestamptz` NOT NULL | Never moves |
| `step_up_1_until`, `step_up_2_until` | `timestamptz` NULL | §4.8 |

- Indexes: `(account_id)`, `(absolute_expires_at)` for purging.
- Retention: deleted on sign-out, revoke, expiry (purged hourly) [new].

### 3.6 `email_code_attempts`

| Column | Type | Notes |
| --- | --- | --- |
| `id` | `uuid` PK | Returned to the client; the code is tied to it [v1 L383] |
| `purpose` | `text` NOT NULL | `sign_in_or_up`, `reset_password`, `change_email`, `step_up` |
| `email_key` | `text` NOT NULL | The address the code went to (or, for a decoy, would have) |
| `account_id` | `uuid` NULL | NULL for sign-up and decoys |
| `device_id` | `uuid` NULL | The device that asked; the code is accepted only from it [new] |
| `code_mac`, `key_id` | `bytea`, `smallint` NOT NULL | Random for a decoy, so no code matches |
| `decoy` | `boolean` NOT NULL | No email is delivered (§7) |
| `tries` | `smallint` NOT NULL DEFAULT 0 | Burnt at 5 [v1 L383] |
| `created_at`, `expires_at`, `consumed_at` | `timestamptz` | `expires_at` = +10 min (D1) |

- Retention: deleted 24 h after `expires_at` [new]. The record of sent emails (30 days [v1 L393]) is the `notify`
  module's.

### 3.7 `oauth_links` and `oauth_transactions`

`oauth_links`:

| Column | Type | Notes |
| --- | --- | --- |
| `id` | `uuid` PK | |
| `account_id` | `uuid` NOT NULL FK → `accounts` ON DELETE CASCADE | |
| `provider` | `text` NOT NULL | Config key: `google`, `github`, or `oidc:<name>` |
| `issuer` | `text` NOT NULL | Exact issuer URL; `https://github.com` for GitHub [new] |
| `subject` | `text` NOT NULL | OIDC `sub`, or GitHub's numeric user id [new] |
| `created_at`, `last_used_at` | `timestamptz` NOT NULL | |

- UNIQUE `(issuer, subject)`: one provider identity belongs to at most one account (ASVS V6.8.1) [v1 L324].
- No email, no provider tokens are stored [new]: the link needs only the subject (ASVS V10.1.1) [V].

`oauth_transactions` (one per authorization request, at most 10 minutes) [new]:

| Column | Type | Notes |
| --- | --- | --- |
| `id` | `uuid` PK | |
| `state_hash` | `bytea` NOT NULL UNIQUE | SHA-256 of `state` |
| `binding_hash` | `bytea` NOT NULL | SHA-256 of the binding cookie value (§5.2) |
| `code_verifier` | `text` NOT NULL | PKCE, plain (§3 table) |
| `nonce_hash` | `bytea` NULL | OIDC only |
| `provider` | `text` NOT NULL | |
| `purpose` | `text` NOT NULL | `sign_in` or `link` |
| `session_id` | `uuid` NULL FK → `sessions` ON DELETE CASCADE | Required for `link` |
| `device_id` | `uuid` NULL | |
| `return_route` | `text` NOT NULL | A route id from a closed list, never a URL (§4.6) |
| `created_at`, `expires_at`, `consumed_at` | `timestamptz` | |

- Retention: deleted at consumption or 1 h after expiry.

### 3.8 `totp_credentials`

| Column | Type | Notes |
| --- | --- | --- |
| `account_id` | `uuid` PK FK → `accounts` ON DELETE CASCADE | |
| `seed_ciphertext`, `key_id` | `bytea`, `smallint` NOT NULL | AES-256-GCM, nonce and tag included |
| `confirmed_at` | `timestamptz` NULL | Usable only once confirmed with a first code |
| `last_step` | `bigint` NULL | Highest accepted 30-second step; any step ≤ it is refused (ASVS V6.5.1) [new] |

### 3.9 `agents`, `agent_tokens`, `transfer_codes`, `rate_limits`

`agents`: `id uuid PK`, `name text NOT NULL UNIQUE`, `created_by uuid NOT NULL`, `created_at`, `disabled_at NULL`
[v1 L668–669].

`agent_tokens`:

| Column | Type | Notes |
| --- | --- | --- |
| `id` | `uuid` PK | |
| `agent_id` | `uuid` NOT NULL FK → `agents` ON DELETE CASCADE | |
| `token_hash` | `bytea` NOT NULL UNIQUE | Shown once, stored as a hash [v1 L668] |
| `label` | `text` NOT NULL | First 8 characters after the prefix, for display only [new] |
| `scopes` | `text[]` NOT NULL | Each in the closed list, today only `studio.draft` [v1 L671]; CHECK enforced |
| `created_at`, `expires_at` | `timestamptz` NOT NULL | 1–90 days, default 30 [v1 L668]; CHECK on the range |
| `revoked_at`, `last_used_at` | `timestamptz` NULL | |

`transfer_codes`: `id uuid PK`, `profile_id uuid NOT NULL UNIQUE FK → profiles ON DELETE CASCADE` (one live code per
profile [new]), `code_mac bytea NOT NULL UNIQUE`, `key_id smallint`, `created_at`, `expires_at` (+10 min [v1 L390]),
`consumed_at NULL`. Deleted at use or 1 h after expiry [new].

`rate_limits`: the table `rate-limiter-flexible` uses for its Postgres store (key, points, expiry). Whether the
library takes a schema name, or the table is created by our migration with `tableCreated: true`, is `[U]` and is
settled by the packet that builds §6.

### 3.10 Events published

Written to the outbox in the same transaction as the change (ADR-0002, rule 1) [new]:

| Event | When | Consumers [A] |
| --- | --- | --- |
| `identity.profile_moved` | A device profile moved into an account or to another device | `saves`, `runs` (no data change; ownership only) |
| `identity.profile_merged` | A device profile merged into another profile | `saves`, `runs` (combine data, Q-018) |
| `identity.profile_deleted` | A profile was deleted | Every module holding profile data |
| `identity.account_deleted` | An admin confirmed a deletion | Every module holding account data [v1 L344] |
| `identity.email_requested` | Any email the identity module wants sent | `notify` |
| `identity.audit` | Every security event in §4 marked "audited" | `audit` (kept 1 year [v1 L393]) |

## 4. Flows

Shapes are illustrative (`name {fields}` → `status {fields}`), not final API paths or OpenAPI. Every flow that
changes state is a `POST` (§5.3). "Rotate" means: issue a new session token for the same `sessions.id`, store its hash,
set the cookie; the old token stops working at once.

### 4.1 Create and use a device profile [M0]

1. `createDeviceProfile {name?, avatar?}`. Limits: per-IP device bucket (§6).
2. Without a valid device cookie, the server creates a `devices` row and sets `__Host-tohe_dev` (§5.2) [new].
3. In one transaction: lock the `devices` row, count its profiles, refuse a sixth [v1 L126, L392] →
   `409 {error: "device_full"}`.
4. Insert the profile. An empty name gets a suggested name and avatar [v1 L163]; a given name passes the name filter
   [v1 L338].
5. → `201 {profileId, name, avatar}`. No public ID [v1 L126].
6. **Use.** Every request that acts as a profile names `profileId`. The server resolves the device cookie, then checks
   `profiles.device_id = device.id` (or, when signed in, `profiles.account_id = session.account_id`). Any mismatch
   answers `404 {error: "not_found"}`, the same as a missing profile [v1 L401] [new].
7. `listDeviceProfiles {}` → `200 {profiles: [{profileId, name, avatar}]}`, only this device's rows.
8. `deleteDeviceProfile {profileId}` → deleted at once [v1 L342]; `identity.profile_deleted`. No PIN, since a device
   profile has none [A].
9. **Retention job** (daily): delete device profiles unused for 90 days and devices unseen for 90 days [v1 L392].

### 4.2 Transfer a device profile with a code

1. Device A: `createTransferCode {profileId}`. Device A must own the profile.
2. The server draws 8 characters from Crockford base32 (40 bits), shown as `XXXX-XXXX` [new]; stores its MAC, replacing
   any live code for that profile; expiry 10 minutes, single use [v1 L390].
3. → `201 {code, expiresAt}`. The code is shown once.
4. Device B: `redeemTransferCode {code}`. Limits: per-IP code bucket (§6). Input is upper-cased, `I`/`L` read as `1`,
   `O` as `0`, dashes and spaces stripped (Crockford rules) [new].
5. In one transaction: find the row by MAC, check not expired and not consumed, lock device B's row, refuse a sixth
   profile, set `profiles.device_id = B`, mark the code consumed. Device B gets a device cookie if it has none.
6. → `200 {profileId, name, avatar}`. Every failure answers `400 {error: "invalid_or_expired"}` [new].
7. Event `identity.profile_moved`. Device A's next request for that profile gets `404`; the Play app says the profile
   moved [A].

### 4.3 Sign-up and sign-in by email code

1. `requestEmailCode {email, purpose: "sign_in_or_up"}`. One entry point for both, so the client never learns which
   one it is (§7). Limits: per address 1/min and 5/h [v1 L384], per-IP sign-in bucket [v1 L388].
2. Normalise the email (§3.2). In one transaction, insert an `email_code_attempts` row and an
   `identity.email_requested` outbox row in **every** branch (§7):

   | Case | Attempt | Email |
   | --- | --- | --- |
   | Active account | `account_id` set | Sign-in code |
   | No account, registration open | `account_id` NULL | Sign-up code |
   | No account, registration closed; or account suspended | `decoy = true` | Outbox row marked `deliver = false` [new] |

   Registration modes are Q-012; until it is resolved, registration is open [A].
3. → `202 {attemptId, expiresIn: 600, resendAfter: 60}`, identical in every case.
4. `verifyEmailCode {attemptId, code}`. Limits: per-IP code bucket. The attempt must belong to the caller's device
   [new].
5. Atomically: `UPDATE … SET tries = tries + 1 WHERE id = $1 AND consumed_at IS NULL AND expires_at > now() AND
   tries < 5 RETURNING …`; compare the MAC with `timingSafeEqual`. Single use [v1 L383].
   - Wrong, decoy, expired or burnt → `400 {error: "invalid_code"}` in every case.
6. Right code, existing account → create a `play` session (§5), audited → `200 {status: "signed_in"}`.
7. Right code, no account → `200 {status: "needs_sign_up", signUpToken}`. The token is single use, 10 minutes,
   stored as a hash on the attempt row [new]. Telling the caller now is safe: they have proven they control the
   address.
8. `completeSignUp {signUpToken, ageConfirmed16: true, termsVersion, profile: {name, avatar} | moveProfileIds: [id]}`
   - Refused unless `ageConfirmed16` is true and `termsVersion` is current [v1 L319–320].
   - Creates the account with `email` from the attempt, never from the request [new].
   - Creates the first profile [v1 L127], or moves the listed device profiles in (§4.5) [v1 L172].
   - Creates a `play` session. → `201 {status: "signed_in"}`.
9. **No account exists before step 8** [new]. Nothing in steps 1–7 creates, reserves or changes an account
   (pre-account hijacking, §8).
10. When the terms version changes, the next request with a session answers `403 {error: "terms_changed"}` until
    `acceptTerms {termsVersion}` [v1 L320].

### 4.4 Password: set, sign in, reset, change, remove; email change

All optional [v1 L321]. Password rules [new], from ASVS 5.0 V6.2 [V]:

- 8–128 characters; any characters; no composition rules; checked exactly as received, no trimming or case change.
- Refused if in the bundled top-passwords list (at least the top 3,000, V6.2.4) or the context words list
  (`tohe`, `toheplay`, `tò he`, `tohe play`, and the variants with digits appended; V6.1.2, V6.2.11).
- Breached-password check (V6.2.12): Q-015.
- Never expires (V6.2.10).

Flows:

1. **Set** `setPassword {password}`: needs step-up 2 (§4.8) [new]. Audited; email notice [new].
2. **Sign in** `signInWithPassword {email, password}`. Limits: per-IP sign-in bucket; per-address lockout, 10 wrong
   lock it for 5 minutes [v1 L385].
   - Unknown email, no password set, suspended account: run one Argon2id verify against a fixed dummy hash with the
     same parameters, then fail (§7) [new].
   - Any failure → `401 {error: "invalid_credentials"}`. Locked → `429 {error: "try_later", retryAfter}`, keyed by
     address, so it says nothing about whether an account exists.
   - Success → `play` session, audited. If the stored hash uses old parameters, rehash [new].
3. **Reset** [v1 L321]: `requestEmailCode {email, purpose: "reset_password"}` (same no-discovery rules as §4.3) →
   `verifyEmailCode` → `200 {status: "reset_ready", resetToken}` (single use, 10 min) → `resetPassword {resetToken,
   password}`. Effects: replace the stamp, delete every session (§4.10), clear the lockout [v1 L385], create a new
   session, send a notice [new]. On an account with TOTP the reset also needs a TOTP code (ASVS V6.4.3) [new].
4. **Change** `changePassword {currentPassword, newPassword}` (ASVS V6.2.3) [new]. Replace the stamp; delete the
   other sessions; rotate this one (ASVS V7.4.3) [new].
5. **Remove** `removePassword {}`: step-up 2; refused if no other way in would remain (§4.7) [v1 L326].
6. **Email change** [v1 L322]: step-up 2 (ASVS V7.5.1) [new] → `requestEmailCode {email: new, purpose:
   "change_email"}` → `verifyEmailCode` → email and `email_key` updated in one transaction.
   - If the new address belongs to another account, the response is still `202`, and that address receives a notice
     instead of a code [new]: the person asking controls that inbox anyway, so nobody else learns anything.
   - Effects: replace the stamp, delete the other sessions, rotate this one, notice to the **old** address [new].

### 4.5 Move a device profile into an account

1. At sign-up: `completeSignUp {…, moveProfileIds}` (§4.3, step 8) [v1 L172].
2. When signed in: `moveDeviceProfileToAccount {profileId}`. The device cookie must own the profile and the session
   must be on that device [new].
3. In one transaction: lock the account row; refuse if the account already has 5 profiles →
   `409 {error: "account_full"}` [v1 L127]; `UPDATE profiles SET device_id = NULL, account_id = $a, public_id = $p`
   (§3.3) [v1 L339].
4. → `200 {profileId, publicId}`. The `profileId` is the one the device used [v1 L126].
5. Event `identity.profile_moved`.
6. **Merge** (instead of a move) `mergeDeviceProfile {profileId, intoProfileId}`: delete the device profile, insert
   `profile_aliases (profileId → intoProfileId)`, event `identity.profile_merged` [v1 L340]. When a merge is offered,
   and how data combines: Q-018.

### 4.6 OAuth: sign in and link by subject

Providers: Google and generic OIDC issuers through `openid-client` discovery; GitHub through `openid-client` as a
plain OAuth 2 server with configured endpoints, its subject read from `GET https://api.github.com/user` (`id`) with
the built-in `fetch` [v1 L323] [T, checked in spike S2]. Each provider can be switched off (Q-012).

1. `startOAuth {provider, purpose: "sign_in" | "link", returnRoute}`.
   - `link` needs a session with step-up 2 [v1 L325].
   - `returnRoute` must be in the closed list of route ids (for example `settings.links`, `door`); anything else is
     refused [v1 L417] [new].
2. The server makes `state` (32 random bytes), a PKCE verifier (`randomPKCECodeVerifier`, S256 challenge), a `nonce`
   for OIDC, and a binding token. It stores the transaction (§3.7, 10 minutes), sets `__Host-tohe_oauth` to the
   binding token, and answers `302` to `buildAuthorizationUrl(…)` [V]. Scope: `openid` only for OIDC, none for
   GitHub [new]: no email is needed.
3. Callback `GET …?code&state&iss`:
   1. Find the transaction by `SHA-256(state)`; require the binding cookie's hash to match, `expires_at > now()`, and
      consume it with `consumed_at IS NULL` in the same `UPDATE`. Any failure → the door with a generic error.
   2. `authorizationCodeGrant(config, url, {pkceCodeVerifier, expectedState, expectedNonce, idTokenExpected})`
      [V for the first two options; U for the last two]. It checks the ID token's signature, issuer, audience and
      nonce (ASVS V6.8.2, V10.5.1, V10.5.4) and the `iss` response parameter when the server supports it (V10.2.2)
      [T].
   3. Subject key = `(issuer, sub)`. Provider tokens are discarded [new]. The email claim is never read for any
      decision [v1 L324].
4. `sign_in`: a link with that key and an active account → create a `play` session (rotate), audited, redirect to the
   route. No link → the door with `{status: "not_linked"}`, offering email-code sign-in. Whether a first OAuth
   sign-in can create an account is Q-019; until then it cannot [A].
5. `link`: the transaction's `session_id` must be the caller's session and step-up 2 still valid.
   - Key linked to this account → no-op.
   - Key linked to another account → `{error: "linked_elsewhere"}`. The caller controls that provider identity, so this
     discloses nothing to a stranger [new].
   - Otherwise insert the link; audited; notice to the account's email [v1 L327].
6. The redirect always goes to the fixed path of `returnRoute` on the same host [v1 L417].

### 4.7 Unlink; the last way in

1. `unlinkProvider {linkId}`: step-up 2 [v1 L325]; the link must belong to the account.
2. Count the ways in that would remain [v1 L326]: the email code (while the email sign-in method is on), the password
   (if set and the method is on), and each other link whose provider is on [A]. Zero → `409 {error: "last_way_in"}`.
3. Delete the link; replace the stamp; delete the other sessions [new]; audited; notice to the email [v1 L327].
4. The same count guards `removePassword` (§4.4).

### 4.8 Step-up

Two levels for two threats [v1 L373–375]. Each lasts 10 minutes on the device [v1 L377], stored on the session row
and checked against the database clock [new].

| Level | Threat | Proof | Lock | Guards |
| --- | --- | --- | --- | --- |
| 1 | A child on a shared phone [v1 L374] | Manage PIN, 6 digits [v1 L352, L386] | 5 wrong lock it for 5 min [v1 L386] | Add, rename, delete profiles [v1 L337]; switching from a child's profile to an adult's [v1 L176, L353] |
| 2 | Someone holding a session who is not its owner [v1 L375] | Password, or an email code to the account's address [v1 L375] | Password lockout (§4.4) or code limits (§4.3) | Link and unlink [v1 L325]; set or remove password, email change, set PIN, deletion, session list revoke [new] |

1. `stepUp {level: 1, pin}` or `stepUp {level: 2, password}`; for level 2 by code: `requestEmailCode {purpose:
   "step_up"}` (to the session's account only) then `verifyEmailCode`.
2. Success sets `step_up_N_until = now() + 10 min` and rotates the token [new]. Level 2 also satisfies level 1 [A].
3. A guarded action checks `step_up_N_until > now()`; otherwise `403 {error: "step_up_required", level}`.
4. An OAuth sign-in never counts as step-up: v1 names only a PIN, a password or an email code [v1 L374–375]; this is
   the documented fallback ASVS V6.8.4 asks for [V].
5. What the 4-digit profile PIN guards, as distinct from the manage PIN, is Q-017. Setting the manage PIN needs step-up
   2 [new].

### 4.9 Sessions per surface

| | Players (`play`) | Console | Studio |
| --- | --- | --- | --- |
| Host | Players' host [v1 L148] | `console.` [v1 L150] | `studio.` [v1 L151] |
| Sign-in | Email code, password, OAuth | Email, password and TOTP [v1 L683] | Own sign-in [v1 L151]; TOTP: Q-016 |
| Idle limit | 90 days, sliding [v1 L370] | 30 min (D3) [new] | 30 min (D3) [new] |
| Absolute limit | 365 days (D2) [new] | 12 h, not sliding [v1 L372, L683] | 12 h, not sliding [v1 L372] |
| Step-up 2 | §4.8 | Required for sensitive actions [v1 L683]; what proves it: Q-016 | — |
| Concurrent sessions | No cap; listed and revocable by the user (ASVS V7.1.2, V7.5.2) [new] | No cap; listed [new] | No cap; listed [new] |

**Console sign-in with TOTP** (`otplib`) [v1 L683]:

1. `consoleSignIn {email, password}` with the same rules as §4.4. Success creates a session in state `pending_totp`
   with a 5-minute absolute limit [new], and sets the console cookie.
2. A `pending_totp` session can call only `submitTotp {code}`; every other call answers `401` [new].
3. `submitTotp {code}`: verify with `otplib` over the decrypted seed, accepting the current step and one step either
   side [new]; refuse any step ≤ `last_step` (ASVS V6.5.1); store the new `last_step`; set `state = "active"` and the
   12-hour limit; rotate. Limits: per-IP code bucket; 5 wrong end the pending session [new].
4. **Enrolment**: the first console sign-in of an account without a confirmed TOTP shows the seed once (otpauth URI)
   and requires one valid code before `confirmed_at` is set [new]. Losing the TOTP device, backup codes and the first
   owner's one-time setup token [v1 L686] are Q-016.

### 4.10 Security stamp and revoke all

1. Each account has a random `security_stamp`. A session stores the stamp it was issued under.
2. Every request reads the session row joined to its account and requires, in one query: the token hash matches,
   `state` allows the call, both limits are in the future, `sessions.stamp = accounts.security_stamp`, and the account
   is `active`. A mismatch deletes the session row and answers `401` (D4) [v1 L370–371].
3. The stamp is replaced, and every session of the account deleted in the same transaction, on [v1 L371] [new]:
   password reset; suspension [v1 L403]; deletion request (Q-020); "sign out everywhere" by the user or by staff
   [v1 L692]; TOTP reset.
4. The stamp is replaced and every **other** session deleted (this one rotated) on: password change, password removal,
   email change, unlink [new].
5. `revokeSession {sessionId}` and `listSessions {}` let a user see and end their own sessions, after step-up 2
   (ASVS V7.5.2) [new].
6. Staff can end every session of one user [v1 L692], and every session of every user (one `DELETE`) for an incident
   (ASVS V7.4.5) [new].
7. Sign-out deletes the row and clears the cookie (ASVS V7.4.1) [new]. When a session ends, the Play app says so and
   never falls back silently to a device profile [v1 L176–177].

### 4.11 Agent tokens

1. Staff create an agent and its tokens in the console [v1 L698]; creating a token needs console step-up 2 [new].
   Which roles may do it is the console module's [A].
2. `createAgentToken {agentId, scopes, expiresInDays}`: scopes ⊆ the closed list (`studio.draft` today) [v1 L671];
   1–90 days, default 30 [v1 L668].
3. Token = `tohe_agt_` + base64url of 32 random bytes [new]; the prefix lets secret scanners find leaked tokens.
4. → `201 {token, label, expiresAt}`. Shown once; only the hash is kept [v1 L668].
5. Use: `Authorization: Bearer <token>` on the API that serves the scope, never a cookie [new]. Every use is audited,
   refusals included [v1 L670]. A token never creates a session and cannot call any identity flow [v1 L674].
6. Revoke one token, or disable the agent, which revokes all of its tokens [v1 L669].
7. Never granted to any agent, enforced by tests: players' data, sign-in, power over people (roles, tokens), final
   decisions, secrets and settings [v1 L672–677].

### 4.12 Account and profile deletion; suspension

1. **Profile**: `deleteProfile {profileId}` needs step-up 1 [v1 L337]; deleted at once [v1 L342]; the last profile
   of an account cannot be deleted [v1 L127] → `409 {error: "last_profile"}`. Event `identity.profile_deleted`.
2. **Account**: `requestAccountDeletion {}` needs step-up 2 [new]. Sets `status = "deletion_requested"` and
   `deletion_due_at = now() + 7 days` [v1 L343]. Audited; email notice [new].
3. After `deletion_due_at`, the account appears in the console's deletion queue. It is never deleted automatically
   [v1 L343].
4. An admin confirms (console step-up 2). One transaction deletes the account row; `ON DELETE CASCADE` removes its
   profiles, aliases, links, sessions, TOTP and attempts. Event `identity.account_deleted` so other modules delete
   what they own [v1 L344]. Public IDs are not reused [new].
5. What the user can do during the 7 days (cancel, sign in, appear on boards) is Q-020.
6. **Suspension** (console): `status = "suspended"`, stamp replaced, sessions deleted. A suspended account has no way
   in and is invisible: off boards, links revoked, its ID not found [v1 L403–404]. Its sign-in attempts get the same
   answers as an unknown address (§7) [new].

## 5. Sessions and cookies

### 5.1 Token format

- Every bearer secret (device credential, session token, OAuth binding token, `state`, sign-up and reset tokens, agent
  token) is 32 bytes from `crypto.randomBytes`, sent as base64url (43 characters) [new]. 256 bits ≥ the 128 bits ASVS
  V7.2.3 asks for [V].
- Stored only as SHA-256 (§3). JWTs are never used for sessions (ADR-0004). `jose` is used only where a token must
  leave the server (none in this spec).

### 5.2 Cookies

All cookies: `__Host-` prefix (so `Secure`, `Path=/`, no `Domain`: bound to one host), `HttpOnly`, `SameSite=Lax`
(ADR-0004; ASVS V3.3.1–V3.3.4) [V].

| Cookie | Host | Holds | Max-Age |
| --- | --- | --- | --- |
| `__Host-tohe_dev` **[M0]** | Players' host | Device credential | 90 days, refreshed with `last_seen_at` [v1 L392] [new] |
| `__Host-tohe_sid` | Players' host | `play` session token | Until the idle limit, refreshed when it slides |
| `__Host-tohe_oauth` | Players' host | OAuth binding token | 10 minutes; cleared at the callback |
| `__Host-tohe_console` | `console.` | Console session token | 12 h |
| `__Host-tohe_studio` | `studio.` | Studio session token | 12 h |

- The games host sets and receives no cookie [v1 L149] (ADR-0002, rule 3).
- `SameSite=Lax` still sends the OAuth binding cookie on the provider's top-level `GET` redirect back, which the
  callback needs [T].
- Local dev: browsers treat `http://localhost` as a secure context, so `__Host-` cookies should work there [U]; the
  packet that builds §5 checks it in Chrome and Firefox.

### 5.3 CSRF and origin checks [new]

ASVS V3.5.1–V3.5.3 [V]:

1. Every state change is a `POST`; `GET` never changes state (the OAuth callback consumes only its own transaction).
2. Every `POST` must carry `Content-Type: application/json`, which a cross-site form cannot send without a CORS
   preflight; the API answers no CORS preflight for these routes.
3. Every `POST` must carry an `Origin` equal to its own host's origin, and, when present, `Sec-Fetch-Site:
   same-origin`. Otherwise `403`.
4. `SameSite=Lax` is the third layer.

### 5.4 Rotation, idle and absolute expiry

- **Rotation** (same `sessions.id`, new token): at sign-in, at TOTP verification, at step-up, on password change, email
  change and unlink (§4.4–4.10). Signing in always issues a new token, never adopts one the client brought (ASVS
  V7.2.4) [new].
- **Sliding** (`play` only): `idle_expires_at = now() + 90 days`, written at most once per 24 h per session [new];
  never past `absolute_expires_at`.
- **Lookup**: one indexed query per request (§4.10). The server never trusts a cookie-side cache of session state
  (the 2FA-bypass class in §8) [new].
- **Purge**: an hourly job deletes rows past either limit [new].

## 6. Rate limits and lockouts

Implemented with `rate-limiter-flexible`'s Postgres store on the API's pool (ADR-0004). One instance, no Redis.

**Keys** [new]:

- An email address is keyed by `SHA-256(email_key)`, so the limiter table holds no plain addresses.
- An IP is keyed by the full IPv4 address, or by the **/64 prefix** of an IPv6 address, so rotating addresses inside
  one allocation does not reset a counter (§8).
- The client IP comes from `X-Forwarded-For` only through the configured number of trusted proxy hops (the k3s
  ingress, ADR-0005); otherwise the socket address.

| v1 rule | Limiter key | Points / window | Block | On hit |
| --- | --- | --- | --- | --- |
| Codes to one address: 1/min [v1 L384] | `email_send_m:<h(email)>` | 1 / 60 s | — | `429 {error: "try_later", retryAfter}`, the same for any address |
| Codes to one address: 5/h [v1 L384] | `email_send_h:<h(email)>` | 5 / 3600 s | — | As above |
| Email code: 5 tries [v1 L383] | `email_code_attempts.tries` (a column) | 5 per attempt | Attempt burnt | `400 {error: "invalid_code"}` |
| Wrong passwords: 10 lock 5 min; reset ends it [v1 L385] | `pw_fail:<h(email)>` | 10 / 300 s | 300 s | `429 {error: "try_later"}`; `resetPassword` deletes the key |
| Manage PIN: 5 wrong lock 5 min [v1 L386] | `pin_manage:<account id>` | 5 / 300 s | 300 s | `429` |
| Profile PIN: rate-limited [v1 L387] | `pin_profile:<profile id>` | 5 / 300 s [new] | 300 s [new] | `429` |
| Per IP, sign-in or code request [v1 L388] | `ip_signin:<ip>` | 10 / 60 s | — | `429` |
| Per IP, typing a code (email, transfer, TOTP) [v1 L388] | `ip_code:<ip>` | 10 / 60 s | — | `429` |
| Per IP, PIN or parent gate [v1 L388] | `ip_pin:<ip>` | 10 / 60 s | — | `429` |
| Profile renames: 5 per 24 h, moderators unlimited [v1 L391] | `rename:<profile id>` | 5 / 86400 s | — | `429` |
| Device creation **[M0]** | `ip_device:<ip>` | 30 / 3600 s [new] | — | `429` |
| TOTP: 5 wrong [new] | pending session counter | 5 per pending session | Session deleted | `401` |
| Proof of work before a code [v1 L332, L389] | — | — | — | Q-013 |

- Wrong-password lockout is per address, not per account, so it behaves the same for addresses with no account (§7).
- **Malicious lockout** (ASVS V6.1.1): locking someone's password stops only password sign-in for 5 minutes; their
  email code still works, under its own limits [new].
- **Store failure**: if the limiter cannot reach Postgres, identity routes fail closed with `503` [new]. Availability
  of sign-in is traded for no unlimited guessing.
- Every lockout is audited [new].

## 7. No account discovery

No response reveals whether an email address has an account: decoy attempts, the same answer and the same timing
[v1 L399–400].

| Operation | Every answer, whatever the address | Equal work in every branch |
| --- | --- | --- |
| `requestEmailCode` (any purpose except `step_up`) | `202 {attemptId, expiresIn, resendAfter}`, or the same `429` | One attempt insert, one outbox insert (`deliver = false` for a decoy), one HMAC |
| `verifyEmailCode` (wrong code) | `400 {error: "invalid_code"}` | One `UPDATE … RETURNING`, one MAC compare (decoys hold a random MAC) |
| `signInWithPassword`, `consoleSignIn` | `401 {error: "invalid_credentials"}`, or the same `429` | Exactly one Argon2id verify (a dummy hash when there is no account or no password) |
| Email change to a taken address | `202` as for a free one | The same inserts; the notice replaces the code |
| Public ID lookup (child, suspended, malformed, unknown) | `404 {error: "not_found"}` | Malformed IDs are refused before the query; others run the same query [v1 L359, L404] |
| Another account's profile | `404 {error: "not_found"}` [v1 L401] | The same ownership query |

**Timing** [new]:

1. Do the same work in every branch (the table's last column).
2. Never await the email send: the request only writes an outbox row in its own transaction; `notify` delivers it
   later (v1's outbox [v1 L724]).
3. Tests prove both by instrumentation (the same sequence of hashing, inserts and outbox writes per branch, T-24) and
   by a coarse timing check (T-25).

After a code is verified, the caller has proven control of the address, so §4.3 step 7 may say that no account exists.

## 8. Threat model (STRIDE)

Assets: A1 account and its profiles; A2 device profiles; A3 sessions; A4 email addresses; A5 staff console; A6 agent
tokens; A7 stored secrets (§3).

The rows tagged **[R]** are the classes from the [auth research note](../research/2026-12-07-auth-options.md#21-security-advisories-per-package-ghsa)
(Better Auth advisories); every one is designed against.

| # | STRIDE | Asset | Threat | Mitigation | Test |
| --- | --- | --- | --- | --- | --- |
| TH-01 | Spoofing | A1 | **[R] Pre-account hijacking through email code**: an attacker starts a sign-up with the victim's address (or sets a password first) and later shares the account | No account row exists until a code sent to the address is verified (§4.3 step 9); the email is taken from the attempt; a password can be set only by a signed-in owner with step-up 2; OAuth never creates an account from an email | T-20, T-21 |
| TH-02 | Spoofing | A1 | **[R] Auto-link by unverified email**: an IdP identity with the victim's email signs into the victim's account | Links only by `(issuer, subject)` (§3.7); the email claim is never read; no link without a signed-in owner and step-up 2 | T-40, T-41 |
| TH-03 | Spoofing | A1, A3 | **[R] OAuth `state` misuse**: a leaked or replayed `state` used as a login link, or login CSRF | `state` alone never authenticates: it must match a stored hash, the binding cookie, an unexpired and unconsumed transaction, and the PKCE verifier; consumed once (§4.6) | T-42, T-43 |
| TH-04 | Spoofing | A1 | **[R] Missing PKCE**: a stolen authorization code redeemed | PKCE S256 on every flow, including GitHub; verifier deleted at use | T-44 |
| TH-05 | Spoofing | A1 | IdP mix-up or a forged ID token | Exact issuer per provider; `iss` checked; signature, `aud`, `nonce` checked by `openid-client` (ASVS V10.2.2, V10.5) | T-45 |
| TH-06 | Spoofing | A1 | Guessing an email code | 6 digits, 5 tries per attempt, 1/min and 5/h per address, 10/min per IP, bound to attempt and device, 10 minutes | T-22, T-23, T-60 |
| TH-07 | Spoofing | A1 | Credential stuffing and password guessing | Per-address lockout independent of IP; per-IP bucket; top-passwords list | T-30, T-61 |
| TH-08 | Spoofing | A1 | **[R] IPv6 rotation against rate limits** | IPv6 keyed by /64; per-address keys ignore the IP; trusted-proxy IP parsing | T-62, T-63 |
| TH-09 | Spoofing | A3 | Session fixation | A new token at every sign-in and privilege change; a client-supplied token is never adopted | T-50 |
| TH-10 | Spoofing | A3 | Cross-site request forgery, including **[R]** a bypass of the trusted-origins check | `POST` only, JSON content type, exact `Origin`, `Sec-Fetch-Site`, `SameSite=Lax` (§5.3) | T-55 |
| TH-11 | Spoofing | A2 | Guessing a transfer code | 40 bits, single use, 10 minutes, one live code per profile, per-IP code bucket | T-07 |
| TH-12 | Spoofing | A6 | A leaked agent token | Hash only; scoped; 1–90 days; prefix for secret scanning; revoke and disable | T-80, T-81 |
| TH-13 | Tampering | A1, A2 | Acting as another profile by sending its id | Ownership checked on every request; mismatch is `not_found` | T-03, T-04 |
| TH-14 | Tampering | A3 | **[R] Open redirect** after sign-in or OAuth | Only route ids from a closed list; redirects go to fixed same-host paths [v1 L417] | T-46 |
| TH-15 | Tampering | A2, A1 | A race creating a sixth profile | Owner row locked before counting (§3.3) | T-02 |
| TH-16 | Repudiation | A5, A6 | Staff or agent actions with no trace | Every security event and every agent use, refusals included, audited, kept 1 year [v1 L393, L670, L702] | T-82, T-90 |
| TH-17 | Information disclosure | A4 | Account discovery through answers or timing | §7 | T-24, T-25, T-26 |
| TH-18 | Information disclosure | A7 | A database dump yields usable secrets | Hashes, keyed MACs, peppered Argon2id, encrypted TOTP seeds; keys outside the database (§3) | T-91 |
| TH-19 | Information disclosure | A1 | Finding a child's or a suspended account's profile | `not_found`, the same as unknown [v1 L359, L404] | T-27 |
| TH-20 | Denial of service | A1 | Locking a victim out with wrong passwords | Lockout is 5 minutes and stops only the password path | T-61 |
| TH-21 | Denial of service | A4 | Email bombing | 1/min and 5/h per address; per-IP bucket; optional proof of work (Q-013) | T-60 |
| TH-22 | Denial of service | A2 | Flooding device rows | Per-IP device bucket; 90-day cleanup | T-08 |
| TH-23 | Elevation of privilege | A5 | **[R] 2FA bypass through cached sessions**: a session counted as signed in before TOTP | A `pending_totp` state on the row, read from the database on every request; no cookie-side cache | T-70, T-71 |
| TH-24 | Elevation of privilege | A3 | **[R] Stale sessions after deletion**, suspension, password reset (including device-only "anonymous" users) | Stamp check on every request; stamp replaced and rows deleted in the same transaction; cascades from accounts and devices | T-51, T-52, T-53 |
| TH-25 | Elevation of privilege | A1 | Step-up that never expires, or a stolen session doing level-2 actions | Server-side 10-minute timestamps; guarded actions listed in §4.8 | T-54 |
| TH-26 | Elevation of privilege | A1 | Removing the last way in (self-lockout) or an attacker removing the owner's way in | Count check; step-up 2; notices to the email | T-47 |
| TH-27 | Elevation of privilege | A6 | An agent reaching beyond its scope | Closed scope list; tokens never open sessions or identity flows [v1 L672–677] | T-83 |
| TH-28 | Elevation of privilege | A1 | A child switching to an adult's profile without the PIN | Step-up 1 on that switch [v1 L176, L353]; scope of the profile PIN is Q-017 | T-56 |
| TH-29 | Elevation of privilege | A5 | Password reset bypassing TOTP | A reset on a TOTP account also requires a TOTP code | T-72 |
| TH-30 | Elevation of privilege | A5 | TOTP code replay | `last_step` refuses reuse | T-73 |

## 9. OWASP ASVS checklist

- **Version**: OWASP ASVS **5.0.0**, stable release of 30 May 2025, the latest listed on
  [asvs.owasp.org](https://asvs.owasp.org/) on 2026-12-07 [V]. The requirement text and levels come from the
  [5.0.0 CSV](https://github.com/OWASP/ASVS/raw/v5.0.0/5.0/docs_en/OWASP_Application_Security_Verification_Standard_5.0.0_en.csv)
  [V]. ASVS 5.0 renumbered the chapters: authentication is **V6**, session management **V7**.
- ASVS levels are cumulative, so level 2 means every L1 and L2 requirement. The table maps all of them in V6 and V7,
  then the related cookie, origin, OAuth and hashing requirements.
- **Status**: `Design` (met by the section named), `Test` (proved by the test named), `N/A` (with why), `Gap` (not met
  yet; the open question decides).

### 9.1 V6 Authentication

| Req | L | Requirement (short) | Status |
| --- | --- | --- | --- |
| 6.1.1 | 1 | Rate limiting and anti-automation documented, avoiding malicious lockout | Design §6; Test T-61 |
| 6.1.2 | 2 | Context-specific words list documented | Design §4.4 |
| 6.1.3 | 2 | All authentication pathways documented with their strength | Design §2.4 |
| 6.2.1 | 1 | Passwords at least 8 characters | Design §4.4; Test T-31 |
| 6.2.2 | 1 | Users can change their password | Design §4.4 |
| 6.2.3 | 1 | Change needs current and new password | Design §4.4; Test T-32 |
| 6.2.4 | 1 | Checked against the top 3,000 passwords | Design §4.4; Test T-31 |
| 6.2.5 | 1 | No composition rules | Design §4.4; Test T-31 |
| 6.2.6 | 1 | `type=password` fields | Design: a Play and console UI rule, checked in their packets |
| 6.2.7 | 1 | Paste and password managers allowed | Design: same UI rule |
| 6.2.8 | 1 | Password verified exactly as received | Design §4.4; Test T-31 |
| 6.2.9 | 2 | Passwords of 64+ characters allowed | Design §4.4 (up to 128); Test T-31 |
| 6.2.10 | 2 | No periodic rotation | Design §4.4 |
| 6.2.11 | 2 | Context words refused | Design §4.4; Test T-31 |
| 6.2.12 | 2 | Checked against breached passwords | Gap: Q-015 |
| 6.3.1 | 1 | Stuffing and brute-force controls as documented | Test T-30, T-61, T-62 |
| 6.3.2 | 1 | No default accounts | Design: the first owner comes from a one-time setup token [v1 L686], Q-016 |
| 6.3.3 | 2 | MFA, or a combination of single factors | Console: Design §4.9 (password + TOTP). Players: Gap, single factor by design (email code, or password, or OAuth); Q-014 |
| 6.3.4 | 2 | No undocumented pathways; consistent strength | Design §2.4; Test T-92 |
| 6.4.1 | 1 | Initial secrets random, short-lived | N/A: no system-generated passwords. The setup token follows §5.1 (Q-016) |
| 6.4.2 | 1 | No hints or secret questions | Design: none exist |
| 6.4.3 | 2 | Reset does not bypass MFA | Design §4.4 step 3; Test T-72 |
| 6.4.4 | 2 | Lost MFA factor: identity proofing as at enrolment | Gap: Q-016 |
| 6.5.1 | 2 | OOB codes and TOTP usable once | Test T-22 (email), T-73 (TOTP) |
| 6.5.2 | 2 | Low-entropy lookup secrets hashed with a slow salted hash | N/A: no lookup secrets (no backup codes yet, Q-016). Short codes use keyed MACs, PINs peppered Argon2id (§3) |
| 6.5.3 | 2 | Codes and TOTP seeds from a CSPRNG | Design §3, §5.1 (`node:crypto`) |
| 6.5.4 | 2 | OOB codes ≥ 20 bits | Design: 6 random digits [v1 L383] |
| 6.5.5 | 2 | OOB ≤ 10 min, TOTP ≤ 30 s | Design §4.3 (D1), §4.9; Test T-23 |
| 6.6.1 | 2 | SMS/phone OTP rules | N/A: no phone channel |
| 6.6.2 | 2 | OOB codes bound to their request | Design §3.6 (attempt and device); Test T-22 |
| 6.6.3 | 2 | OOB codes rate-limited | Design §6; Test T-60 |
| 6.8.1 | 2 | Users namespaced by IdP | Design §3.7 `(issuer, subject)`; Test T-40 |
| 6.8.2 | 2 | Assertion signatures always validated | Design §4.6 (`openid-client`); Test T-45 |
| 6.8.3 | 2 | SAML assertions used once | N/A: no SAML |
| 6.8.4 | 2 | IdP authentication strength checked, or a documented fallback | Design §4.8 step 4: an IdP sign-in never counts as step-up |

### 9.2 V7 Session management

| Req | L | Requirement (short) | Status |
| --- | --- | --- | --- |
| 7.1.1 | 2 | Idle and absolute limits documented; deviations from NIST SP 800-63B justified | Design §4.9. NIST 800-63B-4 asks AAL1 to re-authenticate at least every 30 days and AAL2 every 24 h [V]. Players: 90 days idle, 365 absolute is a deviation, justified as: the session protects game progress, every account-changing action needs a 10-minute step-up (§4.8), and sign-in is single factor (Q-014). Console and Studio: 12 h and 30 min, within AAL2 |
| 7.1.2 | 2 | Concurrent sessions per account documented | Design §4.9 (no cap, listed) |
| 7.1.3 | 2 | Federated session systems documented | Design §4.6: provider sessions are independent of ours; none is single sign-on across our hosts |
| 7.2.1 | 1 | Tokens verified in a trusted backend | Design §4.10 |
| 7.2.2 | 1 | Dynamically generated tokens | Design §5.1 |
| 7.2.3 | 1 | Reference tokens ≥ 128 bits from a CSPRNG | Design §5.1 (256 bits) |
| 7.2.4 | 1 | New token on authentication and re-authentication | Design §5.4; Test T-50 |
| 7.3.1 | 2 | Inactivity timeout | Design §4.9 (D3); Test T-57 |
| 7.3.2 | 2 | Absolute lifetime | Design §4.9 (D2); Test T-57 |
| 7.4.1 | 1 | Terminated sessions unusable | Design §4.10; Test T-51 |
| 7.4.2 | 1 | Sessions end when an account is disabled or deleted | Design §4.12; Test T-52 |
| 7.4.3 | 2 | Option to end other sessions after a factor changes | Design §4.4, §4.10 (done without asking); Test T-53 |
| 7.4.4 | 2 | Visible logout | Design: a Play, console and Studio UI rule |
| 7.4.5 | 2 | Admins end sessions of one or all users | Design §4.10 step 6; Test T-58 |
| 7.5.1 | 2 | Full re-authentication before changing auth attributes | Design §4.8 (step-up 2 on email, password, links); Test T-54 |
| 7.5.2 | 2 | Users see and end their sessions after re-authenticating | Design §4.10 step 5; Test T-58 |
| 7.6.1 | 2 | RP and IdP session lifetimes behave as documented | Design §4.6: our session never depends on the IdP's |
| 7.6.2 | 2 | No session without user consent or action | Design §4.6 (binding cookie from a user-started flow); Test T-43 |

### 9.3 Related requirements outside V6 and V7

| Req | L | Requirement (short) | Status |
| --- | --- | --- | --- |
| 3.3.1–3.3.4 | 1–2 | `Secure`, `__Host-`, `SameSite`, `HttpOnly` | Design §5.2; Test T-55 |
| 3.5.1–3.5.3 | 1 | CSRF defences, non-safe methods | Design §5.3; Test T-55 |
| 3.5.4 | 2 | Separate applications on separate hosts | Design §5.2 (players, console, Studio, games) |
| 3.7.2 | 2 | Redirects only to allowlisted hosts | Design §4.6; Test T-46 |
| 10.1.1 | 2 | Tokens only where needed | Design §3.7 (provider tokens discarded) |
| 10.1.2 | 2 | Values accepted only from a flow this user agent started | Design §4.6; Test T-43 |
| 10.2.1 | 2 | PKCE or `state` against CSRF | Design §4.6 (both); Test T-44 |
| 10.2.2 | 2 | Mix-up defence with several servers | Design §4.6; Test T-45 |
| 10.5.1–10.5.4 | 2 | `nonce`, `sub`, exact issuer, `aud` | Design §4.6; Test T-45 |
| 10.5.5 | 2 | Back-channel logout | N/A: not used |
| 11.4.2 | 2 | Passwords stored with a slow KDF | Design §3 (Argon2id) |

## 10. Test plan

- **Unit**: pure functions, no database (Vitest).
- **Integration**: the `identity` module against a throwaway Postgres from Testcontainers (ADR-0006), through its
  HTTP routes, with a fake clock and a fake outbox reader. Never the owner's databases.
- Names are the Vitest `describe › it` strings. Files sit next to the module, `*.test.ts` (unit) and `*.int.test.ts`
  (integration).

| ID | Level | File › test name | Proves |
| --- | --- | --- | --- |
| T-01 **[M0]** | Integration | `device-profiles.int › creates a device and a profile on first call and sets __Host-tohe_dev` | §4.1 |
| T-02 **[M0]** | Integration | `device-profiles.int › refuses a sixth profile per device, also under 10 concurrent requests` | [v1 L126], TH-15 |
| T-03 **[M0]** | Integration | `device-profiles.int › answers not_found for another device's profile id` | TH-13 |
| T-04 **[M0]** | Integration | `device-profiles.int › answers not_found without a device cookie or with a forged one` | TH-13 |
| T-05 | Integration | `device-profiles.int › keeps the profile id when the profile moves into an account` | [v1 L126, L339], ADR-0004 guardrail 2 |
| T-06 **[M0]** | Integration | `device-profiles.int › retention deletes profiles unused and devices unseen for 90 days, with their sessions` | [v1 L392], TH-24 |
| T-07 | Integration | `transfer-code.int › moves the profile once, keeps its id, refuses reuse, expiry after 10 min and wrong codes alike` | [v1 L390], TH-11 |
| T-08 **[M0]** | Integration | `device-profiles.int › limits device creation per IP and per IPv6 /64` | §6, TH-22 |
| T-09 | Unit | `public-id › Damm check digit detects every single-digit error and adjacent swap; rejects bad input before lookup` | §2.2 |
| T-10 | Integration | `profiles.int › merge leaves an alias that resolves to the surviving profile` | [v1 L340] |
| T-20 | Integration | `email-code.int › creates no account row before the code is verified` | TH-01 |
| T-21 | Integration | `email-code.int › completeSignUp takes the email from the attempt, not from the request` | TH-01 |
| T-22 | Integration | `email-code.int › a code is single use, tied to its attempt and device, burnt after 5 wrong tries` | [v1 L383], TH-06 |
| T-23 | Integration | `email-code.int › a code expires after 10 minutes` | D1, TH-06 |
| T-24 | Integration | `discovery.int › every branch of requestEmailCode and signInWithPassword does the same hashing, inserts and outbox writes and returns the same body` | §7, TH-17 |
| T-25 | Integration | `discovery.int › median response time of known and unknown addresses differs by less than 10% over 200 requests` | §7, TH-17 |
| T-26 | Integration | `discovery.int › email change to a taken address answers like a free one` | §4.4, TH-17 |
| T-27 | Integration | `discovery.int › child, suspended, malformed and unknown public ids all answer not_found` | TH-19 |
| T-30 | Integration | `password.int › wrong password, unknown email and no password answer the same 401` | §4.4, TH-07 |
| T-31 | Unit | `password-policy › accepts 8–128 chars of any composition unchanged; refuses top passwords and context words` | §4.4 |
| T-32 | Integration | `password.int › change needs the current password, rotates this session and ends the others` | §4.4 |
| T-33 | Integration | `password.int › reset ends every session and clears the lockout` | [v1 L371, L385] |
| T-40 | Integration | `oauth.int › links and signs in by (issuer, subject) only; the same subject from another issuer is a different identity` | [v1 L324], TH-02 |
| T-41 | Integration | `oauth.int › an IdP identity whose email equals an account's email does not sign into that account` | TH-02 |
| T-42 | Integration | `oauth.int › a valid state without the binding cookie, or used twice, or expired, is refused` | TH-03 |
| T-43 | Integration | `oauth.int › no session is created from a callback the user agent did not start` | TH-03, V7.6.2 |
| T-44 | Integration | `oauth.int › every authorization request carries an S256 PKCE challenge and the grant sends the verifier` | TH-04 |
| T-45 | Integration | `oauth.int › refuses wrong iss, wrong aud, wrong nonce and a bad signature (fake OIDC provider)` | TH-05 |
| T-46 | Integration | `oauth.int › returnRoute outside the closed list is refused; redirects go only to fixed same-host paths` | TH-14 |
| T-47 | Integration | `oauth.int › unlink and removePassword refuse to remove the last way in` | [v1 L326], TH-26 |
| T-48 | Integration | `oauth.int › link and unlink need step-up 2 and send a notice` | [v1 L325, L327] |
| T-50 | Integration | `sessions.int › sign-in, step-up and TOTP issue a new token and the old one stops working` | §5.4, TH-09 |
| T-51 | Integration | `sessions.int › a stamp change ends sessions on the next request` | [v1 L370–371], TH-24 |
| T-52 | Integration | `sessions.int › suspension, deletion request and deletion end every session` | TH-24 |
| T-53 | Integration | `sessions.int › password change, email change and unlink end other sessions` | §4.10 |
| T-54 | Integration | `step-up.int › level 1 and 2 expire after 10 minutes (fake clock); guarded actions answer step_up_required` | [v1 L377], TH-25 |
| T-55 | Integration | `sessions.int › cookies carry __Host-, Secure, HttpOnly, SameSite=Lax; POST without JSON, wrong Origin or cross-site Sec-Fetch-Site is refused` | §5.2, §5.3, TH-10 |
| T-56 | Integration | `step-up.int › switching from a child's profile to an adult's needs level 1` | [v1 L176], TH-28 |
| T-57 | Integration | `sessions.int › play slides to 90 days and stops at 365; console and studio stop at 12 h and after 30 min idle` | §4.9 |
| T-58 | Integration | `sessions.int › users list and end their sessions after step-up 2; staff end one user's or everyone's` | §4.10 |
| T-60 | Integration | `rate-limits.int › codes to one address: 1 per minute, 5 per hour, same 429 for unknown addresses` | [v1 L384], TH-06, TH-21 |
| T-61 | Integration | `rate-limits.int › 10 wrong passwords lock password sign-in for 5 minutes; email code still works` | [v1 L385], TH-07, TH-20 |
| T-62 | Unit | `client-ip › keys IPv6 by /64, IPv4 by address, and reads X-Forwarded-For only through trusted hops` | TH-08 |
| T-63 | Integration | `rate-limits.int › rotating addresses inside one IPv6 /64 shares one counter` | TH-08 |
| T-64 | Integration | `rate-limits.int › manage PIN locks after 5 wrong for 5 minutes; per-IP buckets hold at 10 per minute` | [v1 L386, L388] |
| T-65 | Integration | `rate-limits.int › identity routes answer 503 when the limiter store is unreachable` | §6 |
| T-70 | Integration | `console-totp.int › a pending_totp session can only submit a TOTP code` | TH-23 |
| T-71 | Integration | `console-totp.int › a pending_totp session expires after 5 minutes and after 5 wrong codes` | TH-23 |
| T-72 | Integration | `console-totp.int › password reset on a TOTP account requires a TOTP code` | TH-29 |
| T-73 | Integration | `console-totp.int › a TOTP code for an already used step is refused` | TH-30 |
| T-80 | Integration | `agent-tokens.int › token shown once, stored as a hash, 1–90 days, default 30` | [v1 L668], TH-12 |
| T-81 | Integration | `agent-tokens.int › revoked, expired and disabled-agent tokens are refused` | [v1 L669], TH-12 |
| T-82 | Integration | `agent-tokens.int › every use is audited, refusals included` | [v1 L670], TH-16 |
| T-83 | Integration | `agent-tokens.int › a token cannot open a session, call identity flows or use a scope outside the closed list` | [v1 L671–677], TH-27 |
| T-90 | Integration | `audit.int › every event marked audited in §4 writes an identity.audit outbox row` | TH-16 |
| T-91 | Integration | `storage.int › no plaintext token, code, PIN, password or TOTP seed is found in any identity table after every flow runs` | §3, TH-18 |
| T-92 | Integration | `routes.int › the identity route table equals the ways in of §2.4 plus the listed flows; nothing else is mounted` | V6.3.4 |
| T-93 | Integration | `deletion.int › account deletion waits 7 days and an admin; it cascades and emits identity.account_deleted` | [v1 L343–344] |
| T-94 | Integration | `profiles.int › the last profile of an account cannot be deleted; a profile delete needs step-up 1` | [v1 L127, L337] |

T-25 measures time, so it can flake on a loaded CI runner. It runs in its own job; a failure is re-run once and both
outputs are kept, never loosened (T-24 is the deterministic proof).

## 11. Libraries

Exactly the set of ADR-0004. Anything else needs a new ADR (ADR-0006, rule on new dependencies).

| Package | Used for here |
| --- | --- |
| `openid-client` | Google and generic OIDC (discovery, authorization URL, PKCE, code grant, ID token checks); GitHub as a plain OAuth 2 server (§4.6) |
| `jose` | Only where a token must leave the server. Nothing in this spec needs it yet |
| `otplib` | Console TOTP: seed generation, code verification (§4.9) |
| `argon2` | Argon2id for passwords and (peppered) PINs (§3) |
| `rate-limiter-flexible` | Every limiter in §6, on its Postgres store |
| `@simplewebauthn/server` | Passkeys, when added. Not used by this spec |
| `node:crypto`, `Buffer` | `randomBytes`, `randomInt`, `randomUUID`, SHA-256, HMAC-SHA-256, AES-256-GCM, `timingSafeEqual`, base64url |

Database access is Kysely (ADR-0003); HTTP calls to GitHub's API use the built-in `fetch`.

## 12. Open questions

Each is an entry in [questions.md](../questions.md). Until one is answered, the spec keeps the `[A]` default named
where it is used.

| Question | Blocks | Default until answered |
| --- | --- | --- |
| Q-011: Child profiles and the age gate | `age_band`, child rules [v1 L350–363], under-16 device profiles | No child profiles; the sign-up confirmation of 16+ only |
| Q-012: Registration modes and sign-in method switches | §4.3, §4.7 | Open registration; every method on |
| Q-013: Proof of work before an email code | §6 | None |
| Q-014: Single-factor player accounts against ASVS L2 | V6.3.3, V7.1.1 | Players single factor, documented as a gap |
| Q-015: Breached-password check | V6.2.12 | Top-passwords list only |
| Q-016: Staff and Studio identities, TOTP recovery, setup token | §4.9, V6.4.4 | Staff are accounts; no recovery path |
| Q-017: Profile PIN against manage PIN | §4.8 | Manage PIN is step-up 1; profile PIN unused |
| Q-018: Move or merge a device profile | §4.5 | Move only; merge built when answered |
| Q-019: Can a first OAuth sign-in create an account? | §4.6 | No |
| Q-020: The 7 days before an account is deleted | §4.12 | Sessions end at the request; no cancel |
| Q-004: Communities and invite codes (existing) | Invite-only registration | — |
| Q-001: Who is the primary player? (existing) | Q-011 | — |

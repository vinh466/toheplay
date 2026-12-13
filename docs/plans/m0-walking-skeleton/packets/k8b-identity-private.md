# Packet K8b: Identity for a private app (invites, usernames, link codes)

- **Milestone:** M0, the walking skeleton.
- **Tier:** T3 (identity, data schema). ADR-0004 guardrail 3: the diff is reviewed by a `reviewer` at effort high, and
  the owner reads it.
- **Worker:** `builder`, effort high (identity, security checks, a migration over K8's tables).
- **Depends on:** K8 and K11 merged (both done); [ADR-0009](../../../decisions/0009-private-app-for-friends.md)
  accepted (2026-12-13).

## Goal

Rework the `identity` module that K8 built into the model of
[ADR-0009](../../../decisions/0009-private-app-for-friends.md), exactly as the
[identity spec](../../../architecture/identity.md) marks **(K8b)**:

- one profile per person, with a unique username;
- a device holds exactly one profile;
- invite codes create profiles, link codes put a profile on another device;
- the owner's commands;
- no limit keyed on IP, and no client address read anywhere.

The `saves` module and the save-sync contract keep working unchanged: the resolver, the save-push limit and the
`identity.profile_deleted` event keep their shapes.

## Read first

- `AGENTS.md`, `docs/guides/development.md` (sections "Local stack" and "API").
- ADR-0009 (the model), ADR-0008 §6 (the cookie conditions), ADR-0004 (own module, libraries, guardrails).
- `docs/architecture/identity.md`, all of it. It is short. Every rule tagged **(K8b)** is this packet's.
- `docs/architecture/contracts/save-sync.md` §3 (the resolver's `404`) and §6 (the deletion event).
- The code K8 built: `apps/api/src/modules/identity/**`, `apps/api/src/platform/{client-ip,http,config}.ts`,
  `apps/api/src/app.ts`, `apps/api/src/main.ts`, `apps/api/src/migrate.ts`, `apps/api/test/device-profiles.int.test.ts`
  and `apps/api/test/support/`.
- Packet [K8](k8-device-profiles.md) (I1–I7): what stays (the outbox, jobs, the body limit, the cookie helpers).

## Decisions

Proposed by the master (2026-12-13) under ADR-0009 and the owner's word that day: "ok chốt , sửa sạch tài liệu, thiết
kế kế hoạch, theo các giả định ổn định tiến hành triển đi". The `[A]` values are the spec's; the owner may change any
of them in the pull request. "Spec §N" means the identity spec.

| # | Point | Proposal | Why |
| --- | --- | --- | --- |
| B1 | Migration | One new migration, `apps/api/src/modules/identity/migrations/2026-12-13-001-private-identity.ts`, doing spec §3.9 in order: refuse to run when `identity.profiles` or `identity.devices` holds a row, with a message that says to run `pnpm stack:reset` in dev; reshape `profiles` and `devices`; create `invite_codes` and `link_codes`; narrow the `retired_ids` CHECK; delete the `ip_device:%` and `profile_churn:%` limiter rows. K8's migration is never edited | Nothing is deployed before K9, so only dev and test databases have K8 rows `[A]`. Refusing is safer than deleting rows whose saves another module holds. Deleting the limiter rows removes the last stored IP addresses |
| B2 | Routes | Under `/api/identity`, with `@hono/zod-openapi`: `POST /invites/redeem` (spec §4.1), `POST /usernames/check` (§4.1 step 2), `GET /me` and `POST /me/delete` (§4.2, §4.5), `POST /link-codes` and `POST /link-codes/redeem` (§4.3). K8's three `/device-profiles` routes are removed. Answers and error codes as the spec says | The spec's names, one prefix per module (K8 I1). Every state change is a `POST` (§5.3) |
| B3 | Codes and the key | Crockford base32 from `crypto.randomInt`: 20 characters for an invite (shown as 4 groups of 5), 10 for a link code (2 groups of 5); input read as spec §4 says. HMAC-SHA-256 over length-prefixed fields under `TOHE_IDENTITY_CODE_KEY` (32 bytes, base64url, required by the API and the owner's commands), `key_id` 1. The key's value never appears in a log or an error | Spec §3. One key at M0 `[A]`; the column lets a rotation come without a migration |
| B4 | Owner commands | `apps/api/src/identity-cli.ts`, run in dev as `pnpm --filter @toheplay/api identity <command>`, with the commands of spec §4.6: `invite create|list|revoke`, `recover`, `signout` (devices and live link codes in one transaction), `limits reset`. It loads the root `.env` like `migrate`, reads only `DATABASE_URL`, `TOHE_IDENTITY_CODE_KEY` and `TOHE_PLAYERS_ORIGIN`, uses a pool of 1, and exits 0 or 1. A command that makes a code prints it only when stdout is a terminal (`process.stdout.isTTY`); otherwise it exits 1 and makes no code `[A]`. In production it runs by `kubectl exec -it` into the API pod, never as a Job (spec §4.6); K9 puts the entry point in the API image beside `migrate`. The command's logic lives in the identity module and is exported from its `index.ts`; the entry point only parses arguments | Spec §4.6. Same shape as `migrate.ts`. A code printed to a terminal reaches no log pipeline. Tests drive the module functions, and one test runs the entry point without a terminal to prove the refusal |
| B5 | Rate limits and the client IP | The limiters of spec §6 (`redeem:global`, `redeem:dev:<device id>`, `username_check:<invite id>`, `link_issue:<profile id>`; `save_push` unchanged). **Take first, give back on success:** a redemption or a `checkUsername` consumes a device point (when it has a valid device) and then a global point before the code is looked up, and rewards both back when the code is live or the replay valid. The consume is atomic in the store, so the bound holds under concurrency. Name the library methods used, with their documentation at the pinned version. Remove the device-creation and churn limiters, `platform/client-ip.ts` and its test, and `TOHE_TRUSTED_PROXY_HOPS` from `config.ts`, `app.ts`, `main.ts`, `identity/index.ts`, `scripts/openapi-document.ts`, `apps/api/turbo.json`, the test settings, `.env.example` and the development guide. Nothing else reads the client address (checked by the master on `main`, 2026-12-13: only `device-profiles.ts` calls `requestClientIp`) | ADR-0009 §4: no limit keys on IP, so no IP is stored. Reading a bucket and taking a point only after a failure would let concurrent guesses pass on one remaining point. A setting nothing reads would only mislead K9's chart |
| B6 | Cookies | Only `platform/http.ts` reads or sets a cookie, through `readHostCookie` and `setHostCookie`, which use the `__Host-` prefix. A new `clearHostCookie` for `deleteMe`. A unit test fails if any other file under `apps/api/src` imports `hono/cookie` | Spec §5.2, ADR-0008 §6 condition 2. The test makes the rule hold for later code too (T-19) |
| B7 | The module's interface | `resolveProfile(c, profileId)`, `limitSavePush`, `runRetention`, `PROFILE_DELETED` and `ProfileDeletedEvent` keep their names and shapes, so `saves` changes nothing. The resolver checks `devices.profile_id` (spec §4.2). `runRetention` returns `{profiles, devices, codes}` | Save sync stays as accepted. The `saves` tests keep passing with a profile made through an invite |
| B8 | Credential on a profile change | Every redemption issues a new device credential, also on a device that had one (spec §5.1). The switch updates `profile_id` and `credential_hash` in one `UPDATE` under the device row's lock | Spec §4.4, TH-09 |
| B9 | Names and avatars | Remove name normalisation, the name filter and the suggested name from `names.ts`; keep `AVATARS` (K8 I5). A redemption without `avatar` gets a random one | Spec §2.2 and §3.2: the username is the only name |
| B10 | Logs | No log line or error carries a code, a credential or a query string | Spec §8 TH-39, and the privacy notice of K6b |
| B11 | Decision record | As with K8, the accepted packet is the record, and the identity spec carries the result. If the build finds the spec wrong or silent, stop and report; the master changes the spec first | One home per fact |

## Scope

**In:**

1. **Migration** (B1), and `db.ts` typed to the new tables.
2. **The module** (`apps/api/src/modules/identity/`):
   - invite redemption with its nonce-bound replay that reuses the first device row, username rules and check (spec
     §2.2, §4.1);
   - the resolver and `getMe`; `deleteMe` (spec §4.2, §4.5);
   - link codes: issue, redeem, switch (spec §4.3, §4.4);
   - the owner commands' logic (spec §4.6) and the entry point (B4);
   - retention extended to codes (spec §4.5);
   - the limiters of B5;
   - removal of what the model drops: device-profile create, list and delete, the 5-profile cap, names, the
     device-creation and churn limiters.
3. **Platform:** B5's removal of the client IP and its setting; B6's cookie rule; `TOHE_IDENTITY_CODE_KEY` in
   `config.ts` (required by the API).
4. **Tests**, one or more per spec §10 ID tagged (K8) or (K8b): T-03, T-04, T-06, T-11 to T-19, T-34, T-35, T-65,
   T-91, T-92, on Testcontainers. Rename `device-profiles.int.test.ts` to the files the spec names. Keep K8's other
   tests that still apply (body limit, `Cache-Control`, the outbox, jobs, the connection budget). The `saves` tests
   get their profile through an invite.
5. **OpenAPI:** `apps/api/openapi.json` regenerated.
6. **Docs:** `docs/guides/development.md` (the new variable, the removed one, the owner commands, how to make a dev
   invite; its identity links point at the new sections, for example `identity.md#53-csrf-and-origin-checks`);
   `.env.example`.
7. **Code comments** that cite the identity spec name the new sections (the K7 numbers such as §3.3, §3.10, §3.11
   and §4.1 step 7 no longer mean the same thing).

**Out:**

- Passkeys (spec §4.7, after M0). `@simplewebauthn/server` is not added.
- Any UI: the entry flow and the link-code screens are K5b's.
- Changes to the `saves` module or `save-sync.md`. If one is needed, stop and report.
- The chart values (K9): K9 gets `TOHE_IDENTITY_CODE_KEY` as a Secret and loses `TOHE_TRUSTED_PROXY_HOPS`.
- Any new dependency. A new one is a stop: report it.

## Paths you may change

`apps/api/**`, `.env.example`, `docs/guides/development.md`.

## Done when

Run with Node 26, with Docker available:

- `pnpm install --frozen-lockfile`, then `pnpm verify` (integration tests included), pass. Paste the tail.
- `grep -rn -i "x-forwarded-for\|remoteAddress\|trustedProxyHops" apps/api/src` finds nothing.
- With the K2 stack up and `.env` from `.env.example`:
  1. `pnpm db:migrate` succeeds twice in a row (the second applies nothing);
  2. `pnpm --filter @toheplay/api identity invite create --label dev` prints a link;
  3. with `pnpm dev`, through Caddy: `POST /api/identity/invites/redeem` with the right `Origin` returns `201` and sets
     `__Host-tohe_dev`; the same code with another nonce returns `400 invalid_or_expired`; `GET /api/identity/me`
     returns the profile; `POST /api/identity/link-codes` returns a code, and redeeming it from a second cookie jar returns `200`;
  4. stop the API and run `pnpm stack:reset`.
  Paste the commands and their answers, with codes and cookies cut.
- The boundary check passes; `apps/api/openapi.json` is current.

## Constraints

- Tests use their own throwaway containers. Never touch another Compose project or the owner's databases.
- Store no user agent, IP or fingerprint. Never log a code or a credential.
- Never edit a merged migration. Never weaken a check. Do not commit, push or open a PR. Do not start file watchers.

## Open questions

- None blocks the build. The `[A]` values of the spec (lifetimes, bucket sizes, the replay window) are the owner's to
  change in review.

## Report

Return:

- the files changed;
- the commands run, with the tails of their output;
- each spec §10 ID with the test that proves it;
- how a point is taken before the code is checked and given back on success, with the rate-limiter-flexible methods
  used and where their documentation says so, at the pinned version;
- every deviation from this packet or the spec, and why;
- open questions.

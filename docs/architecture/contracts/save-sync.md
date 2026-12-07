---
id: ARCH-save-sync
title: Save sync, the saves API and the client rules
status: proposed
date: 2026-12-07
sources:
  - docs/plans/m0-walking-skeleton/packets/k11-save-sync.md
  - docs/decisions/0002-architecture-backbone.md
  - docs/decisions/0004-identity-own-module.md
  - docs/architecture/contracts/game-contract.md
  - docs/architecture/identity.md
---

# Save sync, the saves API and the client rules

How a save made on a device reaches PostgreSQL, and how it comes back. The device is the first database
([ADR-0002](../../decisions/0002-architecture-backbone.md), rule 5): the Play app writes every save to IndexedDB, and
this protocol copies it to the server and back, never in the play path. The server half is the `saves` module
(`apps/api/src/modules/saves`); the Play app (K5) builds the client half against section 7. The decisions are V1–V8
of [packet K11](../../plans/m0-walking-skeleton/packets/k11-save-sync.md), accepted by the owner on 2026-12-07; the
packet is their record (V8). This page describes what is, not progress: status lives in
[the M0 plan](../../plans/m0-walking-skeleton/plan.md).

## 1. Scope

- **In:** one save per profile and game, its revisions, the three endpoints, the server's limits, what happens when a
  profile is deleted, and the rules the Play app follows.
- **Out:** accounts and several devices per profile (a real choice or a merge comes with them), the `catalog` module,
  save history and backups. Revisions are there so that those can come later without changing the table or the
  endpoints (V2).
- **Save data** is what the Game Contract defines ([§8](game-contract.md#8-budgets)): any JSON value except `null`,
  within the game's budget, at most `MAX_SAVE_DEPTH` (64) levels deep, with no own `__proto__` key. A save is scoped to
  the game `id`, whatever version wrote it.

## 2. Model

Schema `saves`, owned by the module (V1). No foreign key reaches `identity` (ADR-0002, rule 1).

`saves.saves`, primary key `(profile_id, game_id)`:

| Column | Type | Notes |
| --- | --- | --- |
| `profile_id` | `uuid` | The profile the save belongs to (identity §2.1: saves belong to the profile) |
| `game_id` | `text` | The game's manifest `id` |
| `revision` | `bigint` | 1 for the first save; each stored push adds 1 |
| `data` | `text` | `JSON.stringify` of the checked value |
| `bytes` | `integer` | UTF-8 length of `data`: the size the budget counts (`saveSize()`) |
| `updated_at` | `timestamptz` | When the server stored this revision |

- **Why `text`, not `jsonb`.** `jsonb` refuses `\u0000` and lone surrogates, which are valid in a JavaScript string and
  so in a save. `JSON.stringify` writes both as ASCII escapes, so `text` keeps them exactly, and a read gives back the
  pushed value code unit for code unit. The server never queries inside a save.
- `saves.deleted_profiles (profile_id uuid PK, deleted_at timestamptz)` records every profile identity deleted (§6).
  It is kept forever: a row is a few dozen bytes, and deleted profile ids never come back (identity §3.11).

## 3. Endpoints

Paths are under `/api`; the shapes are in the checked-in `apps/api/openapi.json`.

| Call | Answers |
| --- | --- |
| `GET /api/saves/{profileId}` | `200 {saves: [{gameId, revision, updatedAt, bytes}]}`, by game id, without data |
| `GET /api/saves/{profileId}/{gameId}` | `200 {gameId, revision, updatedAt, bytes, data}`; `404 not_found` when there is no save |
| `POST /api/saves/{profileId}/{gameId}` with `{baseRevision, data}` | `200 {revision, updatedAt}`; errors below |

Rules for every call:

- **Ownership.** Each call goes through identity's resolver: `404 {error: "not_found"}` unless this request's device
  owns the profile ([identity §4.1](../identity.md#41-create-and-use-a-device-profile-m0), step 7), the same for a
  missing profile, another device's and no cookie. The resolver also marks the profile used and the device seen, so a
  player who only syncs saves is not removed by retention (identity §4.1, step 10).
- **CSRF.** The push is a `POST` and passes the checks of
  [identity §5.3](../identity.md#53-csrf-and-origin-checks-new-m0): `Content-Type: application/json`, the configured
  `Origin`, and `Sec-Fetch-Site: same-origin` when present; otherwise `403 {error: "forbidden"}`. The reads are `GET`
  and change nothing a player can see.
- Every answer carries `Cache-Control: no-store`. `updatedAt` is an ISO 8601 UTC timestamp. Every error is
  `{error: "<code>"}`.
- A malformed `profileId` in a read answers `400 {error: "invalid_request"}`; in a push it answers `404`, because the
  push checks ownership before anything else.

### 3.1 Push

The checks run in this order; the first that fails answers:

| # | Check | Fails with |
| --- | --- | --- |
| 1 | CSRF and origin (identity §5.3) | `403 forbidden` |
| 2 | The body is at most `MAX_SAVE_BYTES` + 4 KiB, before any parse (§5) | `413 too_large` |
| 3 | This device owns the profile (the resolver) | `404 not_found` |
| 4 | The game is known (§5) | `404 not_found` |
| 5 | The profile's push rate (§5) | `429 try_later` with `retryAfter`; `503 unavailable` if its store is down |
| 6 | The body is JSON with `baseRevision` (a positive integer or `null`) and `data` | `400 invalid_request` |
| 7 | `inspectSaveData(data, budget)` of `@toheplay/contract`: over the game's budget | `413 too_large` |
| 8 | Same, any other refusal (not JSON, `null`, too deep, an own `__proto__`) | `400 invalid_save` |
| 9 | The profile is not in `deleted_profiles` (§6) | `404 not_found` |
| 10 | The compare-and-set (§4) | `409 {error: "conflict", revision, updatedAt}` |

Checks 3 to 5 run before the body is parsed, so a request that may not push never makes the server parse up to 1 MiB.
Checks 9 and 10 run in one transaction.

## 4. Revisions and conflicts

A push is a compare-and-set on `revision` (V2). `baseRevision` names the server revision the device's save descends
from, `null` when it descends from none.

| Server has | `baseRevision` | Result |
| --- | --- | --- |
| no save | `null` | Stored as revision 1 → `200 {revision: 1, updatedAt}` |
| revision `r` | `r` | Stored as revision `r + 1` → `200 {revision: r + 1, updatedAt}` |
| revision `r` | `null`, or any number but `r` | Nothing stored → `409 {error: "conflict", revision: r, updatedAt}` |
| no save | a number | Nothing stored → `409 {error: "conflict", revision: null, updatedAt: null}` |

- Two pushes on the same base: exactly one is stored; the other gets `409` with the revision the first made.
- `revision` counts stored pushes. It is not a timestamp and says nothing about which save is newer in play time.

## 5. Limits

- **Body.** The platform caps every request body at 16 KiB; the save routes raise it to `MAX_SAVE_BYTES` + 4 KiB
  (1 MiB + 4 KiB), the largest save plus room for the envelope and JSON escapes (V4). A larger body answers
  `413 too_large` unparsed: at once when its `Content-Length` says so, otherwise as soon as the stream being read
  passes the cap.
- **Known games.** Until the `catalog` module can read a game's manifest, the server accepts pushes only for the games
  in `TOHE_KNOWN_GAMES` (V4): a comma-separated list of `id` or `id:saveBytes` (dev: `hello`). A game's budget is
  `DEFAULT_SAVE_BYTES` (64 KiB) unless its entry says more, and never more than `MAX_SAVE_BYTES` (1 MiB): a larger
  value stops the API at start. The list must give each game the same budget as its manifest's `budgets.saveBytes`.
  An unknown game answers `404 not_found`. Reads do not check the list. The variable is described in
  [the development guide](../../guides/development.md#configuration); K9 turns it into a chart value.
- **Save data.** The server refuses what `inspectSaveData` refuses (Game Contract §8): over the budget is
  `413 too_large`, anything else `400 invalid_save`.
- **Push rate.** 60 pushes per 10 minutes per profile `[A]` (V6), on identity's limiter (rate limits are identity's,
  [ADR-0004](../../decisions/0004-identity-own-module.md)), key `save_push:<profile id>`. Every push that passes
  checks 1–4 takes one point, whatever its outcome, so a stranger cannot spend a profile's points. Over the limit is
  `429 {error: "try_later", retryAfter}` with `Retry-After` in seconds. If the limiter's store cannot be reached, the
  push fails closed with `503 {error: "unavailable"}`. Reads are not limited.

## 6. Deleted profiles

A profile is deleted by identity: a player's delete, the retention job or a device's deletion, each with an
`identity.profile_deleted` event ([identity §3.10](../identity.md#310-events-published)). The `saves` module
subscribes to it as `saves.profile-deleted` (V5; TH-24):

- In one transaction, it records the profile in `deleted_profiles` and deletes the profile's saves. Delivery is at least
  once, so the handler is idempotent: a second delivery changes nothing.
- A push checks `deleted_profiles` in its own transaction and answers `404 not_found` for a listed profile. This
  closes the race of a push that passed the resolver just before the delete: without the record, its row would be
  written after the handler ran, and nothing would ever delete it.
- A push and the handler take the same per-profile advisory lock in their transactions
  (`pg_advisory_xact_lock(hashtextextended('saves:<profile id>', 0))`), so the handler either runs after the push
  commits, and deletes its row, or before the push's check, which then sees the record.

## 7. Client rules (the Play app, K5)

The Play app keeps, per profile and game, the save data, the server revision it descends from (`baseRevision`, `null`
until a push or pull succeeds) and whether it holds changes not yet pushed.

1. **Write IndexedDB first.** A game's `save()` is answered once the save is in IndexedDB, never after a network call
   (ADR-0002, rule 5). The save is then marked unpushed.
2. **The profile exists on the server first.** A push names a profile the server knows, so the app creates the device
   profile (identity §4.1, step 2) before its first push; until then the saves stay local.
3. **Coalesce pushes.** At most one push per profile and game is in flight; a newer save replaces the one waiting, and
   only the latest is sent. A normal player stays far below the push rate.
4. **On `200`**, the app stores the returned `revision` as the save's base and clears the unpushed mark, unless a newer
   local save arrived meanwhile, which stays unpushed on top of that base.
5. **On `409` with a non-null base**, the device wins (V2): its save descends from a server revision, so it pushes
   again with `baseRevision` set to the `revision` of the `409`.
6. **On `409` with a `null` base**, the device lost its local copy (for example, the browser evicted its storage while
   the cookie survived) and started over (V2). The app takes the server's save (`GET`), makes it the local save with
   its revision, and keeps its own local save aside in IndexedDB, unpushed and not lost, until accounts bring a choice.
7. **Pull.** When online, the app lists the profile's saves and fetches each game whose server `revision` is above the
   local base. It **never overwrites an unpushed local save** on pull: that save is pushed instead, and rule 5 applies.
8. **Back off.** On `429`, wait at least `Retry-After`. On `5xx` and network errors, retry with an exponential back-off
   and jitter; the numbers are K5's. A failed push never loses the local save.
9. **On `400` or `413`**, the server refused this save's data; resending it cannot succeed. The app keeps it locally,
   does not retry it, and pushes again only when the game saves something new `[A]`.
10. **On `404`**, the device may not push this profile or game: not its profile, a deleted one, or an unknown game,
    which the server does not tell apart (identity §4.1, step 7). The app keeps the saves locally, stops pushing that
    profile and game, and checks the profile with `listDeviceProfiles`; a profile no longer listed follows identity
    §4.1, steps 2 and 6 `[A]`.

## 8. Open questions

- **A lost answer to a first push.** If the `200` of a `null`-base push is lost, the retry gets `409` with revision 1,
  and rule 6 sets the device's own save aside although the server holds the same data. Either the app compares the
  server's save with its own before setting it aside, or the server answers `200` with the current revision when the
  pushed data equals the stored data. Not decided; for K5's packet `[A]`.
- **One `404` for three causes.** Rule 10 cannot tell an unknown game from a lost profile. A distinct code for an
  unknown game (for example `404 {error: "unknown_game"}`) would let the app keep the profile; V4 chose `not_found`.
- **Budgets in two places.** Until `catalog` exists, a game's budget lives in its manifest and in `TOHE_KNOWN_GAMES`;
  if they differ, the hub accepts saves the server refuses with `413`. `catalog` removes the second copy.

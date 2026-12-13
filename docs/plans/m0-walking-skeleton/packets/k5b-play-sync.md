# Packet K5b: Play sync and the entry flow

- **Milestone:** M0, the walking skeleton.
- **Tier:** T2 (rule of 2026-12-13): a `reviewer` at effort high read this packet and the master took every finding;
  the owner sees it in the pull request. It has no T3 point: it builds the client rules of an accepted contract
  (`save-sync.md`) and the identity flows of an accepted spec, and changes no contract, schema key or dependency. A
  new Dexie key or index (B10) or an API change would be T3, and is a stop.
- **Worker:** `builder`, effort high (a sync protocol with conflicts, retries and identity, and M0's end-to-end proof).
- **Depends on:** K5a merged (and so K10); [K8b](k8b-identity-private.md) merged (the identity routes of
  [ADR-0009](../../../decisions/0009-private-app-for-friends.md)); K11 merged; `save-sync.md` accepted by the owner
  (2026-12-13). It adds workspace links and moves catalog packages into `apps/play`,
  so it takes a turn in the lockfile queue. No new package.

## Goal

The client half of "a save made offline reaches Postgres after reconnecting" (M0 plan). The Play app:

- lets an invited player in: an invite link, a username, and the device holds that profile on the server;
- puts a profile on another device with a link code, and switches a device's profile by ADR-0009's rule;
- pushes and pulls saves by save-sync §7;
- pulls before a game starts, waiting at most 2.5 s;
- never overwrites a save it has not pushed, and spaces its pushes;
- retries calmly when it is offline or refused.

An automated browser test proves the whole path in CI: a save made offline in the hub, reconnect, the row in Postgres.
The same test can run against a deployed stack. It is M0's end-to-end proof before K9.

## Read first

- `AGENTS.md`, `docs/guides/development.md` (sections "API", "Play").
- ADR-0002 rules 2, 3 and 5 (contracts are artefacts; only the hub calls the API; the device is the first database).
  ADR-0006 (the typed client in `packages/api-client` is generated from the checked-in OpenAPI document).
- `docs/architecture/contracts/save-sync.md`, all of it, especially:
  - §3.1 (the push's check order: `411` without `Content-Length`, check 11's replay);
  - §4 ("a replay is not a conflict");
  - §5 (60 pushes per 10 minutes, `Retry-After`; the API refuses to start without `TOHE_KNOWN_GAMES`);
  - §7: the record, and rules 3 to 9 and 11 to 13, which this packet builds. Rules 1, 2 and 10 and the session lock
    are K5a's hub.
- ADR-0009 (one profile per person, one per device, invite and link codes, the switch rule).
- `docs/architecture/identity.md` §2 (usernames), §4.1 to §4.5 (enter with an invite, the resolver and `getMe`, link
  codes, the switch, deletion), §5.2 (the `__Host-tohe_dev` cookie), §5.3 (CSRF and origin), §6 (the limits the
  screens meet), §8 TH-39 (codes in URLs).
- `docs/architecture/play.md` and packet K5a:
  - the store (H10: `records`, `setAside` with its cap of 3 and its reasons, `meta.profile`);
  - the hub's version check (H11), its watcher and restart (H12, H6), the session lock (H7);
  - `beforeInit` and its 2.5 s cap (H14), the E2E harness and test hook (H16).
- The M0 log:
  - the K8b entries: the API refuses to start without `TOHE_PLAYERS_ORIGIN` and `TOHE_IDENTITY_CODE_KEY`; the
    owner's command that makes an invite;
  - the **K5 input from the K8 review**: two requests without a cookie make two devices, so the hub sends its first
    state-changing request alone and waits for the cookie;
  - the K11 entries of 2026-12-13, rounds 2 and 3.
- `apps/api/openapi.json`, `apps/api/src/main.ts`, `apps/api/src/migrate.ts`, `apps/api/test/support/postgres.ts`.
- `archive/v1/tohe-PRD.md` §5.6 (L271–285): "Before a game starts, it pulls the newest saves, waiting at most 2.5 s";
  "A save not yet pushed is never overwritten". An input, not the spec.

## Decisions

Proposed by the master (2026-12-13) under the owner's standing rule: "cứ tự quyết định các giả định tốt sạch rẻ ổn
định và tự làm đi". None is T3. "Rule N" means save-sync §7 rule N.

| # | Point | Proposal | Why |
| --- | --- | --- | --- |
| B1 | One sync engine, its locks | `apps/play/src/sync/` holds one engine that runs every server call, never in the play path: K5a's hub answers saves after IndexedDB (rule 1). **Locks:** a redemption or a pull pass runs under the Web Lock `tohe-sync`, taken per pass and released after it, never for the tab's lifetime. A push runs under `tohe-push:<profileId>:<gameId>` (rule 4), with rule 8's `GET` and write included. **Other tabs:** the engine learns of saves made in any tab by watching the `records` index `unpushed` with Dexie's `liveQuery`. Without `navigator.locks` it runs unlocked `[A]`, and rule 2 and the compare-and-set still guard the data | Rule 4 names the push lock. A short `tohe-sync` stops two tabs from racing a redemption (two devices, one cookie) without blocking a tab that is closing. `liveQuery` sees Dexie writes from every tab |
| B2 | Entry flow (rule 3; identity §4.1, §4.3, §4.4) | **The gate:** while `meta.profile` is absent or its `server` is `local`, every `/play` route shows `/play/join`; no game starts before the device holds its profile on the server (ADR-0009 §3: the network is needed once). **`/play/join`** reads `#invite=<code>` or `#link=<code>` from the URL fragment and removes the fragment at once with `history.replaceState`. A code can also be typed into one field; after Crockford normalisation, 20 characters is an invite and 10 a link code (identity §4). The page carries `<meta name="referrer" content="no-referrer">` (identity TH-39). **Invite on a device without a profile on the server:** the hub writes `meta.profile = {id: crypto.randomUUID(), username: null, server: 'local'}` if there is none, and reuses the `id` of a `local` one. **Invite on a device that holds profile A** (`server: 'created'`): B12's confirm screen comes first; the new profile's id is kept in memory, and `meta.profile` stays A until B12's transaction. **Username:** 500 ms after the last key `[A]` the screen asks `POST /api/identity/usernames/check {code, username}` and shows free or taken. After the first `400 invalid_or_expired` it stops checking and shows (4), so typing never spends the global bucket on a dead code. **Submit** draws a `nonce` (32 random bytes, base64url, kept in memory for this page only `[A]`) and sends `POST /api/identity/invites/redeem {code, username, profileId, nonce}` **alone**, under `tohe-sync`, the button disabled until it answers; a retry after a lost answer sends the same body. Outcomes: (1) `201` or `200`: B12's transaction when the device held A; then `meta.profile = {id, username, server: 'created'}`, then `/play/`. (2) `409 profile_id_taken`: a new id, then redeem again, once. (3) `409 username_taken`: ask for another. (4) `400 invalid_or_expired`: "Mã này không dùng được. Hãy xin mã mới." `[A]`. (5) `400 invalid_request`: the field says the code or username is malformed. (6) `429`: a line with the wait (`retryAfter`). (7) `403`, `5xx` and network errors: "Cần có mạng để vào lần đầu." and a retry button `[A]`. **Link code:** a confirm screen says the device will take that profile (and, when it holds another, B12's warning); then `POST /api/identity/link-codes/redeem {code}`. On `200`: B12 if the device held another profile, then `meta.profile = {id, username, server: 'created'}`. Errors as for an invite | Identity §4.1, §4.3 and §4.4. The master's fixed points (2026-12-13): codes land on `/play/join` in the fragment, which reaches no server or log, and the site (`/`, K6b) never handles a code. An invite on a device that holds A is a switch, so A's unpushed saves follow B12 like any other switch. The first state-changing request still goes alone (the K8 review input) |
| B3 | API client (ADR-0006) | `packages/api-client` (`@toheplay/api-client`, private). Its types are generated from `apps/api/openapi.json` by our own script (`generate`), for the subset the document uses: objects, strings, integers, booleans, arrays, enums, `$ref`, nullable. The output is checked in, with a test that fails when it is stale, as `packages/contract` does for its JSON Schema. A thin typed `fetch` wrapper sends **string bodies only**, never a stream, so the browser always sends `Content-Length` (§3.1 check 2, `411`). It uses `credentials: 'same-origin'` and `Content-Type: application/json` on `POST`, takes an optional `keepalive` (B4), and times out each request after 10 s `[A]`. Errors come back as values (`{status, error, retryAfter}`), never thrown. Only the operations M0 calls. If the document needs more than the subset, stop and report | ADR-0006 says the client is generated. No new dependency: `openapi-typescript` 7.13.0 (npm, 2026-12-13) has a peer of `typescript ^5.x`, and the repository runs TypeScript 7.0, whose programmatic API comes only in 7.1 (ADR-0006, Consequences). Adding it would be T3 and need a second TypeScript |
| B4 | When it pushes (rules 4 and 5) | **Spacing:** a push of one profile and game starts at least `PUSH_SPACING_MS` = 20 000 after the previous one started, re-pushes of rule 8 and retries of rule 11 included (rule 4). A save made after a quiet 20 s goes at once. The start time is written on the record (`pushedAt`, not indexed) in the transaction that reads it for the push, so the spacing holds across tabs and reloads. While `navigator.onLine` is `false`, the engine waits for `online`. **Flush (rule 5)**, only when this body plus every `keepalive` body the app still has in flight fits in 64 KiB; the app counts those bytes in memory. Otherwise the save waits for the next start. (1) On `visibilitychange` to `hidden`: the normal push path (lock, transaction, `pushedAt`) with `keepalive: true`, ignoring the spacing. (2) On `pagehide`: the page may be frozen before IndexedDB or a lock answers. So it sends from an in-memory copy of each waiting record (`data`, `base`, `version`, refreshed after every commit), with `keepalive: true`, without the lock, and skips a `version` already in flight. Its `pushedAt` is written after sending, best effort `[A]`. If that write is lost, the first push after a reload may come sooner than 20 s after the flush: one extra push per page life at most, inside the half of §5's limit that rule 4 leaves spare | Rules 4 and 5. The hub pauses the game on hide (K5a H13), so a flush rarely finds more than one save waiting. A flush whose answer is lost leaves the record unpushed, and rule 11's retry of the same body makes that safe (§4) |
| B5 | Pull (rules 6 and 9) | **Before play:** K5a's `beforeInit(gameId)` runs in parallel with loading the frame (H14). It pulls that one game with `GET /api/saves/{profileId}/{gameId}`, and is skipped at once when offline. If the record is unpushed with a `null` base, the same window pushes it first (spacing permitting), so rule 8 can resolve before `init`. At `PULL_BEFORE_INIT_MS` = 2500 the hook **stops waiting** but aborts nothing: a push or `GET` still running finishes. Its result is written by rules 7 to 9, and K5a restarts the game if the record changed (rule 10). A `404` on the `GET` means nothing to pull. **In the background**, at app start, on `online`, and when the page becomes visible: the engine lists the profile's saves and fetches each game whose server `revision` is above the record's `base` (`null` counts as 0). Every fetched save is written by rule 9's check-and-set in one transaction | v1 PRD §5.6 (2.5 s), rules 6 and 9: "how long it waits is K5's". One request before a game, not two. An aborted push would leave the device unsure of what the server stored; letting it finish costs nothing. A `404` on this read cannot tell "no save" from "not this device's profile" (save-sync §3); both mean nothing to take |
| B6 | Push and its answers (rules 4, 7 and 8) | One push per profile and game in flight, under its lock. One transaction reads `data`, `base` and `version`, writes `pushedAt`, and stores the exact body it will send (B7). Then the engine sends `{baseRevision: base, data}` as a string. **`200`** (rule 7, including §4's replay answer), in one transaction: `base` becomes `revision`, and `unpushed` clears only if `version` is still the one pushed. **`409`** (rule 8) follows the record's `base`. (1) A number: the `409`'s `revision` becomes `base`, and the engine pushes again. (2) A `409` with `revision: null`: push again with a `null` base and keep the record's `base`. (3) A `null` base: still under the push lock, `GET` the server's save. Then, in one transaction, set the current `data` aside through K5a's store (reason `conflict`, cap 3) and make the server's save the record (`base` = its revision, `unpushed` 0, `version` raised); K5a restarts a running game (rule 10). If the `GET` answers `404`, push again with a `null` base | Rules 4, 7 and 8. A lost answer never reaches rule 8: the retry of the same body gets `200` (§4). The spacing bounds a `409` ping-pong between two writers to one push per 20 s, so there is no separate loop cap |
| B7 | Retry and back-off (rule 11) | **Same body first:** a push that got no usable answer (network error, timeout, `5xx`) is retried with the exact body it sent, before any newer save. The body string and its `version` are kept on the record (`inFlight`, not indexed), written in B6's transaction before the request leaves, and cleared when an answer is applied. The answers that clear it are `200`, `409`, `400`, `404` and `413`. After a reload, a record with `inFlight` set is retried with that body first. Its `200` applies rule 7 with the stored `version`; a newer save then waits its turn. The body is at most `MAX_SAVE_BYTES` + 4 KiB, one per profile and game, so storage grows by at most one save per game during an outage. **Back-off** on `5xx` and network errors: 1 s, doubled each failure, capped at 5 min, with full jitter `[A]`, and never sooner than B4's spacing. On `429`, at least `Retry-After`. A success resets it. An `online` event retries at once unless a `Retry-After` or the spacing is still running | Rule 11 ("the numbers are K5's"; "the same body it sent, before any newer save"). Keeping the exact string, not a copy of `data`, keeps the server's byte-for-byte replay check (§4) true even if the record's `data` has moved on. Storing it before sending makes it survive `pagehide` and a reload |
| B8 | Refusals (rules 12 and 13) | **`400` and `413`** (rule 12): the save stays local. The engine stores `refusedVersion` (not indexed) and does not push that record again until its `version` is above it. **`404` on a push** (rule 13): the engine stops pushing that profile and game and asks `GET /api/identity/me`. If the device no longer holds the profile (`404`, or another profile), B12's transaction sets the profile's unpushed saves aside and the hub shows `/play/join` (identity §4.4 step 3). If it still holds it, the game is unknown to the server: the engine stores the game version it was playing (`notFoundVersion`, not indexed), and tries one push again at the next app start or when the hub loads another version of that game. **`403`**: logged once with `console.error` (a configuration fault: the origin), then back-off at the cap | Rules 12 and 13. §8's open point (one `404` for three causes) stays open |
| B9 | What the player sees | The screens of B2, B12 and B13, and K5a's lines (restart, other tab). No sync indicator. No profile list or picker: a device holds one profile. Other errors go to `console` only `[A]` | Calm; sync is invisible when it works. P1 decides any indicator; K5c brings the offline strip |
| B10 | Device data | K5a's store (H10), in the shape fixed for ADR-0009: Dexie `tohe-play` version 1; no `profiles` store; `meta.profile` = `{id: UUIDv4, username: string \| null, server: 'local' \| 'created'}`, one or absent, `local` only until B2 succeeds; `records` keyed `[profileId+gameId]`; `setAside` with reasons `stale-session`, `conflict` and `switched-profile`; no `meta.activeProfileId`. K5b adds only fields that are not indexed, which IndexedDB stores without a new version: `pushedAt` (B4), `inFlight` (B7), `refusedVersion` and `notFoundVersion` (B8). If the build needs a new key or index, it adds Dexie version 2 with an upgrade function, and stops to report it first (T3, data schema) | One schema on the phones; a change is visible and reviewed |
| B11 | End-to-end test (M0's proof) | In `apps/play/e2e/`, on K5a's HTTPS harness. **Inputs:** `TOHE_E2E_BASE_URL` and `TOHE_E2E_DATABASE_URL` `[A]`. Left unset, the test runs its own stack: (1) a Testcontainers Postgres (`@testcontainers/postgresql`, image tag read from `deploy/compose/compose.yaml`, as the API tests do); (2) `node apps/api/src/migrate.ts`; (3) the API from source (`node apps/api/src/main.ts`) on a free `127.0.0.1` port, with `TOHE_PLAYERS_ORIGIN` set to the harness's `https://` origin, a random test `TOHE_IDENTITY_CODE_KEY` and `TOHE_KNOWN_GAMES=hello`, all three required to start; (4) the harness, which proxies `/api/*` to the API. Invites and link codes for the tests come from the owner's commands' logic, `createOwnerCommands` imported from the `identity` module's index, run against the test's database: the command line itself prints a code only to a terminal (K8b B4), so a test cannot use it. Set, the test drives that base URL and queries that database, so K9 can run it against k3d; it then also needs that stack's `TOHE_IDENTITY_CODE_KEY` (`TOHE_E2E_IDENTITY_CODE_KEY` `[A]`) to make invites and link codes in that database. **Tests:** (1) open the invite link, take a username, open `/play/hello`; `context.setOffline(true)`, tap, `context.setOffline(false)`; then `saves.saves` holds the row for that profile and `hello` with the tapped data. This needs no clock: the push is the game's first. (2) After joining, abort `/api/**` (`page.route`), tap, reload, then let the API through: the save reaches Postgres. Playwright's clock (`page.clock`) moves only through the push's back-off. (3) Delete the record through the app's Dexie (K5a's test hook) but keep the profile, then reload: `init` restores the server's save from the pull before play. (4) Context A shows its link code on `/play/me`; context B opens `/play/join#link=<code>` and confirms; B's `/play/hello` starts from A's save. (5) A context holding profile C, with an unpushed save made offline, redeems a link code of profile A: it holds A, and C's save is in `setAside` with reason `switched-profile`. The assertions query Postgres with `pg` | The master's done-when, and the M0 plan's goal 4. No Compose ports: by default the test owns its database. The API's config takes only an `https://` origin (K8), so the harness is HTTPS. The real 20 s stays in the shipped build, and the unit tests prove it with fake timers |
| B12 | Switch (identity §4.4; ADR-0009 §7) | Before an invite or a link code is redeemed on a device holding profile A, the confirm screen says, in one line, that A can come back to this device only with a link code, and how many of A's saves are not yet synced `[A]`. On success for a profile B other than A, one Dexie transaction: every record of A with `unpushed: 1` goes to `setAside` with reason `switched-profile` (the cap of 3 applies); A's records are deleted; `meta.profile` becomes B. K5a's watcher restarts a running game on the profile change (H12), and the background pull fetches B's saves (B5). The same transaction, with `meta.profile` removed, runs when the device no longer holds its profile (B8) | ADR-0009 §7. A's pushed records are on the server, so deleting them loses nothing; A's server data follows retention |
| B13 | Profile screen | `/play/me`: the username and avatar; **"Mã liên kết"**: `POST /api/identity/link-codes`, then the code large in two groups of 5, its link `https://<players' host>/play/join#link=<code>` and a 10-minute countdown; **"Xoá hồ sơ"**: the player types the username, then `POST /api/identity/me/delete {username}`; on `204` the hub deletes the profile's local data, removes `meta.profile` and shows `/play/join`. Copy is placeholder `[A]` | Identity §4.3 step 1 and §4.5 |

## Scope

**In:**

1. **`apps/play/src/sync/`:** the engine (B1, B4–B9), wired to K5a's hub through `beforeInit` and the store.
   **The entry and profile screens** (B2, B12, B13): `/play/join`, `/play/me`, and the gate that shows `/play/join`
   until the device holds a profile. Unit tests on Node against K5a's in-memory store, a fake client and fake timers:
   - rules 3 to 9 and 11 to 13, each named in a test (rules 1, 2 and 10 stay K5a's tests);
   - the first redemption alone; a new id on `profile_id_taken`; each outcome of B2; a retry after a lost answer
     sends the same nonce; no username check after `invalid_or_expired`;
   - an invite on a device holding A runs B12's confirm and transaction;
   - B12's switch transaction, and the same transaction after a `404` from `getMe`;
   - the 20 s spacing:
     - re-pushes and retries included;
     - kept across a reload (`pushedAt`);
   - the flush:
     - both events use `keepalive`;
     - the in-flight 64 KiB count;
     - `pagehide` skips a version already in flight;
     - the next push waits 20 s;
   - rule 7's `version` check while a newer save arrives during a push;
   - each `409` branch of rule 8, including `revision: null` with a numbered `base`, and the `GET` that answers `404`;
   - rule 9's check-and-set losing to an unpushed record;
   - rule 11:
     - an unanswered push is retried with the same body first, also after a reload, and its `200` applies rule 7;
     - back-off, `Retry-After`, `online`;
   - `beforeInit` stops waiting at 2.5 s when the API hangs, and the late push still lands;
   - `refusedVersion` and `notFoundVersion`.
2. **`packages/api-client`:** B3, with its generator, the checked-in output, the staleness test and the wrapper's
   tests (string bodies only).
3. **E2E:** B11, run by `pnpm e2e` and the CI job `e2e` (K5a), which gains a Docker-capable setup if it needs one
   (GitHub's `ubuntu-latest` has Docker).
4. **Docs:**
   - `docs/architecture/play.md`, a section "Sync": the numbers of B4, B5 and B7, the locks, the fields of B10;
   - `docs/guides/development.md`: how to run the E2E tests locally (Docker needed), and its two inputs.

**Out:**

- Passkeys (identity §4.7, after M0); a choice between conflicting or set-aside saves, merges (save-sync §1).
- The hub's session rules (rules 1, 2 and 10, the session lock): K5a. If they need a change, stop and report.
- Any change to the API, its OpenAPI document or `save-sync.md`. If one is needed, stop and report.
- Choosing or changing an avatar, renaming, a list of the profile's devices; sync indicators (B9).
- Service worker, background sync APIs, offline game files (K5c).
- Any new package. Workspace links and catalog packages already accepted (`@testcontainers/postgresql`, `pg`,
  `@types/pg`) are fine; anything else is a stop: report it.

## Paths you may change

`apps/play/**`, `packages/api-client/**`, `docs/architecture/play.md`, `docs/architecture/overview.md` (a link to the
client, if needed), `docs/guides/development.md`, `package.json` (scripts only), `pnpm-workspace.yaml`,
`pnpm-lock.yaml` (through pnpm only), `turbo.json`, `.github/workflows/ci.yml`.

## Done when

Run with Node 26 (`source ~/.nvm/nvm.sh && nvm use 26`), with Docker available:

- `pnpm install --frozen-lockfile` after the change, then `pnpm verify`, pass. Paste the tail.
- `pnpm e2e` passes in **Chromium locally**, with B11's five tests included. Paste:
  - the tail and the time it took;
  - the `saves.saves` row that test (1) found.
  WebKit is proven by CI's `e2e` job, as in K10: the owner's machine lacks WebKit's system libraries, and `sudo` is
  forbidden there.
- The generated client is current, and changing `apps/api/openapi.json` without regenerating fails its test.
- With the stack up, `.env` from `.env.example` (it sets `TOHE_KNOWN_GAMES=hello`), `pnpm build`, `pnpm db:migrate`,
  and the API and the Play dev server running:
  1. make an invite with `pnpm --filter @toheplay/api identity invite create`, open its link, take a username, and
     play `https://toheplay.localhost:8443/play/hello`;
  2. stop the API and tap;
  3. start the API again: after the spacing and any back-off, the save reaches `saves.saves` (`pnpm stack:psql`).
  Stop the servers and run `pnpm stack:reset`.
- `node scripts/check-docs.ts` passes.
- The master, not the builder: CI runs the `e2e` job green, Chromium and WebKit, on the pull request.

## Constraints

- Tests use their own throwaway containers and free `127.0.0.1` ports; never 80, 443 or 5432, never Compose ports,
  never another Compose project. Never point `TOHE_E2E_*` at anything but a throwaway stack.
- Never `sudo` or `--with-deps` on the owner's host. Never weaken a check. Do not commit, push or open a PR. Do not
  start inotify watchers.

## Report

Return:

- the files changed;
- the commands run, with the tails of their output;
- the B11 row and the timings;
- what the generator covers and what it refuses;
- each rule of save-sync §7 from 3 to 9 and 11 to 13, with the test that proves it;
- each deviation from this packet or the specs, and why;
- open questions for save-sync and identity.

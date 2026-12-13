# Packet K5b: Play sync

- **Milestone:** M0, the walking skeleton.
- **Tier:** T2 (rule of 2026-12-13): a `reviewer` at effort high read this packet and the master took every finding;
  the owner sees it in the pull request. It has no T3 point: it builds the client rules of an accepted contract
  (`save-sync.md`) and changes no contract, schema key or dependency. A new Dexie key or index (B10) or an API change
  would be T3, and is a stop.
- **Worker:** `builder`, effort high (a sync protocol with conflicts, retries and identity, and M0's end-to-end proof).
- **Depends on:** K5a merged (and so K10); K8 merged (identity routes, PR #14); K11 merged with `save-sync.md`
  accepted by the owner (as of commit `b6c66f3`). It adds workspace links and moves catalog packages into `apps/play`,
  so it takes a turn in the lockfile queue. No new package.

## Goal

The client half of "a save made offline reaches Postgres after reconnecting" (M0 plan). The Play app:

- creates its device profile on the server;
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
- `docs/architecture/identity.md` §4.1 (create, use, steps 2, 5, 6, 7 and 10), §5.2 (the `__Host-tohe_dev` cookie),
  §5.3 (CSRF and origin), §6 (the device-creation and churn limits; Q-021).
- `docs/architecture/play.md` and packet K5a:
  - the store (H10: `records`, `setAside` with its cap of 3, `meta.activeProfileId`);
  - the hub's version check (H11), its watcher and restart (H12, H6), the session lock (H7);
  - `beforeInit` and its 2.5 s cap (H14), the E2E harness and test hook (H16).
- The M0 log:
  - the K8 entries: the API refuses to start without `TOHE_PLAYERS_ORIGIN` and `TOHE_TRUSTED_PROXY_HOPS`; the churn
    limit;
  - the **K5 input from the K8 review**: two creates without a cookie make two devices, so the hub sends its first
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
| B1 | One sync engine, its locks | `apps/play/src/sync/` holds one engine that runs every server call, never in the play path: K5a's hub answers saves after IndexedDB (rule 1). **Locks:** a create or a pull pass runs under the Web Lock `tohe-sync`, taken per pass and released after it, never for the tab's lifetime. A push runs under `tohe-push:<profileId>:<gameId>` (rule 4), with rule 8's `GET` and write included. **Other tabs:** the engine learns of saves made in any tab by watching the `records` index `unpushed` with Dexie's `liveQuery`. Without `navigator.locks` it runs unlocked `[A]`, and rule 2 and the compare-and-set still guard the data | Rule 4 names the push lock. A short `tohe-sync` stops two tabs from racing a create (two devices, one cookie) without blocking a tab that is closing. `liveQuery` sees Dexie writes from every tab |
| B2 | Device profile on the server (rule 3) | Before any other call, the engine creates the active profile if its `server` is `local`. The call is `POST /api/identity/device-profiles {profileId}` with no name or avatar, so the server suggests both (identity §4.1 step 5). This first state-changing request goes **alone**: nothing else is sent until it answers (the K8 review input). Outcomes: (1) `201` or `200`: store the name and avatar, set `server: created`. (2) `409 profile_id_taken`: one Dexie transaction makes a new id, re-keys the profile, its records and its set-aside saves, and sets `meta.activeProfileId` to the new id; then it creates again (§4.1 step 6). K5a's watcher restarts a running game on it (H12). (3) `409 device_full`: set `server: full`; the saves stay local, and the hub shows one quiet line, "Máy này đã đủ hồ sơ, tiến trình chỉ lưu trên máy." `[A]` (§4.1 step 6: "the app says so"). (4) `429`: wait `Retry-After`. (5) `400`: log and stop (a bug). (6) `403`, `5xx` and network errors: back off (B7) | Identity §4.1 steps 2, 3 and 6, and rule 3. Re-keying with the active profile in one transaction never leaves saves, or the hub's session, under an id that no longer exists |
| B3 | API client (ADR-0006) | `packages/api-client` (`@toheplay/api-client`, private). Its types are generated from `apps/api/openapi.json` by our own script (`generate`), for the subset the document uses: objects, strings, integers, booleans, arrays, enums, `$ref`, nullable. The output is checked in, with a test that fails when it is stale, as `packages/contract` does for its JSON Schema. A thin typed `fetch` wrapper sends **string bodies only**, never a stream, so the browser always sends `Content-Length` (§3.1 check 2, `411`). It uses `credentials: 'same-origin'` and `Content-Type: application/json` on `POST`, takes an optional `keepalive` (B4), and times out each request after 10 s `[A]`. Errors come back as values (`{status, error, retryAfter}`), never thrown. Only the operations M0 calls. If the document needs more than the subset, stop and report | ADR-0006 says the client is generated. No new dependency: `openapi-typescript` 7.13.0 (npm, 2026-12-13) has a peer of `typescript ^5.x`, and the repository runs TypeScript 7.0, whose programmatic API comes only in 7.1 (ADR-0006, Consequences). Adding it would be T3 and need a second TypeScript |
| B4 | When it pushes (rules 4 and 5) | **Spacing:** a push of one profile and game starts at least `PUSH_SPACING_MS` = 20 000 after the previous one started, re-pushes of rule 8 and retries of rule 11 included (rule 4). A save made after a quiet 20 s goes at once. The start time is written on the record (`pushedAt`, not indexed) in the transaction that reads it for the push, so the spacing holds across tabs and reloads. While `navigator.onLine` is `false`, the engine waits for `online`. **Flush (rule 5)**, only when this body plus every `keepalive` body the app still has in flight fits in 64 KiB; the app counts those bytes in memory. Otherwise the save waits for the next start. (1) On `visibilitychange` to `hidden`: the normal push path (lock, transaction, `pushedAt`) with `keepalive: true`, ignoring the spacing. (2) On `pagehide`: the page may be frozen before IndexedDB or a lock answers. So it sends from an in-memory copy of each waiting record (`data`, `base`, `version`, refreshed after every commit), with `keepalive: true`, without the lock, and skips a `version` already in flight. Its `pushedAt` is written after sending, best effort `[A]`. If that write is lost, the first push after a reload may come sooner than 20 s after the flush: one extra push per page life at most, inside the half of §5's limit that rule 4 leaves spare | Rules 4 and 5. The hub pauses the game on hide (K5a H13), so a flush rarely finds more than one save waiting. A flush whose answer is lost leaves the record unpushed, and rule 11's retry of the same body makes that safe (§4) |
| B5 | Pull (rules 6 and 9) | **Before play:** K5a's `beforeInit(gameId)` runs in parallel with loading the frame (H14). It pulls that one game with `GET /api/saves/{profileId}/{gameId}`, and is skipped at once when offline or when the profile's `server` is not `created`. If the record is unpushed with a `null` base, the same window pushes it first (spacing permitting), so rule 8 can resolve before `init`. At `PULL_BEFORE_INIT_MS` = 2500 the hook **stops waiting** but aborts nothing: a push or `GET` still running finishes. Its result is written by rules 7 to 9, and K5a restarts the game if the record changed (rule 10). A `404` on the `GET` means nothing to pull. **In the background**, at app start, on `online`, and when the page becomes visible: the engine lists the profile's saves and fetches each game whose server `revision` is above the record's `base` (`null` counts as 0). Every fetched save is written by rule 9's check-and-set in one transaction | v1 PRD §5.6 (2.5 s), rules 6 and 9: "how long it waits is K5's". One request before a game, not two. An aborted push would leave the device unsure of what the server stored; letting it finish costs nothing. A `404` on this read cannot tell "no save" from "not this device's profile" (save-sync §3); both mean nothing to take |
| B6 | Push and its answers (rules 4, 7 and 8) | One push per profile and game in flight, under its lock. One transaction reads `data`, `base` and `version`, writes `pushedAt`, and stores the exact body it will send (B7). Then the engine sends `{baseRevision: base, data}` as a string. **`200`** (rule 7, including §4's replay answer), in one transaction: `base` becomes `revision`, and `unpushed` clears only if `version` is still the one pushed. **`409`** (rule 8) follows the record's `base`. (1) A number: the `409`'s `revision` becomes `base`, and the engine pushes again. (2) A `409` with `revision: null`: push again with a `null` base and keep the record's `base`. (3) A `null` base: still under the push lock, `GET` the server's save. Then, in one transaction, set the current `data` aside through K5a's store (reason `conflict`, cap 3) and make the server's save the record (`base` = its revision, `unpushed` 0, `version` raised); K5a restarts a running game (rule 10). If the `GET` answers `404`, push again with a `null` base | Rules 4, 7 and 8. A lost answer never reaches rule 8: the retry of the same body gets `200` (§4). The spacing bounds a `409` ping-pong between two writers to one push per 20 s, so there is no separate loop cap |
| B7 | Retry and back-off (rule 11) | **Same body first:** a push that got no usable answer (network error, timeout, `5xx`) is retried with the exact body it sent, before any newer save. The body string and its `version` are kept on the record (`inFlight`, not indexed), written in B6's transaction before the request leaves, and cleared when an answer is applied. The answers that clear it are `200`, `409`, `400`, `404` and `413`. After a reload, a record with `inFlight` set is retried with that body first. Its `200` applies rule 7 with the stored `version`; a newer save then waits its turn. The body is at most `MAX_SAVE_BYTES` + 4 KiB, one per profile and game, so storage grows by at most one save per game during an outage. **Back-off** on `5xx` and network errors: 1 s, doubled each failure, capped at 5 min, with full jitter `[A]`, and never sooner than B4's spacing. On `429`, at least `Retry-After`. A success resets it. An `online` event retries at once unless a `Retry-After` or the spacing is still running | Rule 11 ("the numbers are K5's"; "the same body it sent, before any newer save"). Keeping the exact string, not a copy of `data`, keeps the server's byte-for-byte replay check (§4) true even if the record's `data` has moved on. Storing it before sending makes it survive `pagehide` and a reload |
| B8 | Refusals (rules 12 and 13) | **`400` and `413`** (rule 12): the save stays local. The engine stores `refusedVersion` (not indexed) and does not push that record again until its `version` is above it. **`404` on a push** (rule 13): the engine stops pushing that profile and game and lists the device's profiles. If the profile is missing, it creates it again (B2, so a retired id re-keys). If it is listed, the game is unknown to the server: the engine stores the game version it was playing (`notFoundVersion`, not indexed), and tries one push again at the next app start or when the hub loads another version of that game. **`403`**: logged once with `console.error` (a configuration fault: the origin), then back-off at the cap | Rules 12 and 13. §8's open point (one `404` for three causes) stays open |
| B9 | What the player sees | Only the `device_full` line (B2) and K5a's lines (restart, other tab). No sync indicator, no profile picker. Other errors go to `console` only `[A]` | Calm; sync is invisible when it works. P1 decides any indicator; K5c brings the offline strip |
| B10 | Device data | K5a's keys and indexes (H10) are enough. K5b adds only fields that are not indexed, which IndexedDB stores without a new version: `pushedAt` (B4), `inFlight` (B7), `refusedVersion` and `notFoundVersion` (B8). If the build needs a new key or index, it adds Dexie version 2 with an upgrade function, and stops to report it first (T3, data schema) | One schema on the phones; a change is visible and reviewed |
| B11 | End-to-end test (M0's proof) | In `apps/play/e2e/`, on K5a's HTTPS harness. **Inputs:** `TOHE_E2E_BASE_URL` and `TOHE_E2E_DATABASE_URL` `[A]`. Left unset, the test runs its own stack: (1) a Testcontainers Postgres (`@testcontainers/postgresql`, image tag read from `deploy/compose/compose.yaml`, as the API tests do); (2) `node apps/api/src/migrate.ts`; (3) the API from source (`node apps/api/src/main.ts`) on a free `127.0.0.1` port, with `TOHE_PLAYERS_ORIGIN` set to the harness's `https://` origin, `TOHE_TRUSTED_PROXY_HOPS=1` and `TOHE_KNOWN_GAMES=hello`, all three required to start; (4) the harness, which proxies `/api/*` to the API and appends `X-Forwarded-For`. Set, the test drives that base URL and queries that database, so K9 can run it against k3d. **Tests:** (1) open `/play/hello` and wait for the profile row; `context.setOffline(true)`, tap, `context.setOffline(false)`; then `saves.saves` holds the row for that profile and `hello` with the tapped data. This needs no clock: the push is the game's first. (2) The first visit with `/api/**` aborted (`page.route`); tap; then let the API through. The device, the profile and the save reach Postgres. Playwright's clock (`page.clock`) moves only through the create's back-off; no push was tried before the create, so the spacing never applies. (3) Delete the record through the app's Dexie (K5a's test hook) but keep the profile, then reload: `init` restores the server's save from the pull before play. The assertions query Postgres with `pg` | The master's done-when, and the M0 plan's goal 4. No Compose ports: by default the test owns its database. The API's config takes only an `https://` origin (K8), so the harness is HTTPS. The real 20 s stays in the shipped build, and the unit tests prove it with fake timers |

## Scope

**In:**

1. **`apps/play/src/sync/`:** the engine (B1, B2, B4–B9), wired to K5a's hub through `beforeInit` and the store.
   Unit tests on Node against K5a's in-memory store, a fake client and fake timers:
   - rules 3 to 9 and 11 to 13, each named in a test (rules 1, 2 and 10 stay K5a's tests);
   - the first create alone; re-keying on `profile_id_taken` with `meta.activeProfileId` in the same transaction;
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

- Accounts, several devices per profile, a choice between conflicting or set-aside saves, merges (save-sync §1).
- The hub's session rules (rules 1, 2 and 10, the session lock): K5a. If they need a change, stop and report.
- Any change to the API, its OpenAPI document or `save-sync.md`. If one is needed, stop and report.
- Profile UI, names, avatars on screen; sync indicators (B9).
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
- `pnpm e2e` passes in **Chromium locally**, with B11's three tests included. Paste:
  - the tail and the time it took;
  - the `saves.saves` row that test (1) found.
  WebKit is proven by CI's `e2e` job, as in K10: the owner's machine lacks WebKit's system libraries, and `sudo` is
  forbidden there.
- The generated client is current, and changing `apps/api/openapi.json` without regenerating fails its test.
- With the stack up, `.env` from `.env.example` (it sets `TOHE_KNOWN_GAMES=hello`), `pnpm build`, `pnpm db:migrate`,
  and the API and the Play dev server running:
  1. play `https://toheplay.localhost:8443/play/hello`;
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

# Open questions

One entry per question. An agent may add a question and propose options; only the owner resolves one. A resolved
question keeps its entry and links to where the answer now lives (an ADR, a requirement or a plan log).

Format: `### Q-NNN: title`, then **Status** (`open` | `resolved`), **Raised** (date, by whom, source), the question,
options if any, and **Resolution**.

Q-001 to Q-008 come from v1 PRD §22 ([archive](../archive/v1/tohe-PRD.md)), raised by the extraction on 2026-12-07.

### Q-001: Who is the primary player?

- **Status:** resolved (2026-12-07). Option 2: 16+ players first, family as a later layer.
- The product targets players aged 16+ (v1-ADR-0057), but most v1 games declare ages 3+ and several design rules
  target young children. Who is the primary player of the platform, and of each game?
- **Options** (added 2026-12-07 by a `builder` for P1):
  1. **16+ only.** No child layer at all. The smallest product; drops v1's child rules and the `/family` page for
     good.
  2. **16+ first, family as a later layer** (v1-ADR-0057, v1 PRD §3). Child profiles wait for Q-011; each game keeps
     its own age. Matches the identity spec's default (§12: no child profiles).
  3. **Families with young children first.** Child safety (v1 PRD §6.3) becomes MVP, and the voice and look change.
     Reverses v1's lesson that a family-first front read as for children (v1 PRD §21.1–2).
- **Proposal:** option 2. v1 moved from family-first to a 16+ shelf after the owner found prod "khá là AI" (v1 PRD
  §21.1), and a separate family app was rejected (§21.2). Option 2 keeps that and costs nothing at MVP, which has no
  accounts `[A]`.
- **Resolution:** the owner accepted the proposal (option 2), 2026-12-07: "ok hết, merge và làm đi". See
  [the P1 log](plans/p1-product-reframe/log.md).

### Q-002: Are daily streaks allowed?

- **Status:** resolved (2026-12-07). Option 2: count days, never consecutive days; a missed day never removes anything.
- v1's Ghép Khối daily has a consecutive-day streak; Lấp Ô and Chạm Ghép say a missed day never takes anything away.
  The principle is "no streaks that punish". Which rule is the platform's?
- **Options** (added 2026-12-07 by a `builder` for P1):
  1. **No streaks.** No daily counters at all. Simplest; Ghép Khối loses "Ca hôm nay"'s streak and Lấp Ô its streak
     board (v1 PRD §18).
  2. **Count days, never consecutive days.** A daily may count days played, stamps or badges, and a missed day never
     removes anything (Lấp Ô's stamps, Chạm Ghép's monthly badge, v1 PRD §18). Ghép Khối's streak becomes a count.
  3. **Consecutive streaks shown, with nothing tied to them.** Keeps Ghép Khối as is; a reset still reads as a loss
     `[A]`.
  4. **Each game chooses.** No platform rule; the conflict v1 had (ADR-0001, failure 3) stays possible.
- **Proposal:** option 2. It is the only one that keeps v1's daily modes and the principle "no streaks that punish"
  (v1 PRD §2) at once, and two of the three v1 dailies already follow it.
- **Resolution:** the owner accepted the proposal (option 2), 2026-12-07: "ok hết, merge và làm đi". See
  [the P1 log](plans/p1-product-reframe/log.md).

### Q-003: Is there a UAT stage?

- **Status:** resolved (2026-12-14). Option 1: no UAT; what passes the local and CI checks goes to prod.
- The v1 spec says UAT holds real family data and gates every prod release. The owner set UAT aside on 2026-10-24 to
  test on prod while pre-launch, and the spec never recorded it. Does the rebuild keep a UAT stage?
- **Options** (added 2026-12-07 by a `builder` for P1):
  1. **No UAT before launch.** Dev, CI and prod (ADR-0005); pre-launch testing on prod, as the owner did in v1. A
     prod-like check runs on a throwaway k3d or kind cluster (ADR-0005). Revisit at the public launch.
  2. **A UAT stage on the infra team's k3s.** Prod runs only what ran on UAT (v1-ADR-0041). A second namespace,
     database and hosts for the infra team to run, and one more release step.
  3. **Short-lived preview stacks per PR.** Highest infra cost; nothing in v1 or the rebuild asks for it.
- **Proposal:** option 1, with "public launch" written down as the trigger to reopen it `[A]`. It matches what the
  owner did on 2026-10-24 (v1 PRD §22.3), and before launch prod holds no real players' data `[A]`. The chart already
  makes a second stage cheap to add later (ADR-0005).
- **Resolution:** the owner, 2026-12-14: "không cần, từ test local đây prod cho tôi dùng luôn" (not needed; from the
  local tests push to prod for me to use straight away). See
  [the M0 log](plans/m0-walking-skeleton/log.md).

### Q-004: Communities and invite codes

- **Status:** resolved (2026-12-13). Option 2: invite codes are the only way in; no communities. See
  [ADR-0009](decisions/0009-private-app-for-friends.md).
- Communities and invite codes exist in v1 (v1-ADR-0028), but joining one from an entry was never built. Keep,
  simplify or drop?
- **Options** (added 2026-12-07 by a `builder` for P1):
  1. **Drop both.** Boards are the account's own and the whole server's; registration is open (identity spec §12
     default for Q-012). Least to build and moderate.
  2. **Keep invite codes only, as a registration gate.** No community boards. Useful only if the owner wants a closed
     launch (Q-012).
  3. **Keep v1's communities and build joining from an entry.** A third board, a new entry kind and console pages
     (v1 PRD §7, §9, §13).
- **Proposal:** option 1 for now, reopened if a closed launch is wanted `[A]`. Invites were removed and brought back
  once already in v1 (v1 PRD §21.3), and no rebuild source asks for community boards.

### Q-005: Status page and email subdomain

- **Status:** open, left open deliberately (2026-12-14). The email half is settled: no `notify.`, since
  [ADR-0009](decisions/0009-private-app-for-friends.md) removed email ("no email infrastructure is needed"). The
  status page stays open; it reopens when an outage leaves invited players unable to tell whether Tò He is down
  `[A]` (master, 2026-12-14, [P1 log](plans/p1-product-reframe/log.md)).
- v1 docs list the steps for `status.` and `notify.` but do not confirm they were live. Are they in the rebuild, and
  when?
- **Options** (added 2026-12-07 by a `builder` for P1):
  1. **Each with the area that needs it.** `notify.` with the first email packet (accounts, NEXT); a status page at
     the public launch. DNS for both is the infra team's (ADR-0005), so each is a request to them.
  2. **Both before the MVP.** Nothing at MVP sends email (no accounts), so `notify.` would sit unused.
  3. **Neither.** Rely on the infra team's monitoring (ADR-0005); players see no status when Tò He is down, and email
     shares the main domain's reputation.
- **Proposal:** option 1. It follows the order of the areas (v1 PRD §15 ties `notify.` to email) and adds no work to
  the MVP `[A]`.

### Q-006: What is the MVP?

- **Status:** resolved (2026-12-07). Option 1: cut 1 is the MVP; cut 2 (accounts and sync across devices) is the
  first NEXT milestone.
- Which areas form the first release? A possible cut `[A]` from the extraction: (1) shelf and play, device profiles,
  offline saves, public pages, Game Contract; (2) accounts and sync; (3) rooms and boards; (4) Studio and console.
- **Options** (added 2026-12-07 by a `builder` for P1):
  1. **Cut 1 only:** shelf and play, device profiles, offline saves, public pages, the Game Contract, plus the games of
     Q-007 and error telemetry. Progress stays on one device (v1 PRD §5.6); no public names, boards or tables, so no
     console is needed.
  2. **Cuts 1 and 2:** adds email-code accounts and sync across devices, so the player's loop step 3 (keep progress
     in an account, v1 PRD §1) works at launch. Adds email (`notify.`, Q-005) and the identity work after K8.
  3. **Cuts 1 to 3:** close to v1 without the Studio. Adds rooms, boards, ranked replay and a minimal console for
     moderation (ADR-0005: prod is never patched by hand).
- **Proposal:** option 1, with cut 2 as the first NEXT milestone. M0 already builds every boundary it needs
  (M0 plan, ADR-0002 growth path), and ADR-0004 orders identity "smallest first". Each later cut adds modules without
  changing the shape (ADR-0002). See the P1 triage proposals in [the P1 plan](plans/p1-product-reframe/plan.md).
- **Resolution:** the owner accepted the proposal (option 1), 2026-12-07: "ok hết, merge và làm đi". See
  [the P1 log](plans/p1-product-reframe/log.md).

### Q-007: Which games come back?

- **Status:** resolved (2026-12-07). Option 2: Ghép Khối, Chạm Ghép and Lấp Ô, plus `hello` as the technical
  reference; Tiến Lên next, with rooms.
- All seven v1 games, or a subset? Ghép Khối was the reference real game and Chạm Chấm the minimal one.
- **Options** (added 2026-12-07 by a `builder` for P1):
  1. **All seven.** Tiến Lên needs rooms (online), Vườn Rau the Studio's pack, and Vân Du Ký is the largest game
     (v1 PRD §18), so the MVP grows to Q-006 option 3 or more.
  2. **The solo DOM games:** Ghép Khối, Chạm Ghép and Lấp Ô, plus `hello` as the technical reference. None needs
     accounts or rooms; board-style games on DOM stay small (v1 PRD §19, §21.7). Tiến Lên next, with rooms.
  3. **Ghép Khối and `hello` only.** Proves the contract on one real game; a shelf of one or two games looks empty
     (v1 PRD §21.2).
- **Proposal:** option 2 `[A]`. Three solo games fill the shelf at MVP without pulling accounts, rooms or the Studio
  forward. Not verified: the cost of porting each v1 game to the new contract, since no v1 game code was read.
- **Resolution:** the owner accepted the proposal (option 2), 2026-12-07: "ok hết, merge và làm đi". See
  [the P1 log](plans/p1-product-reframe/log.md).
- **Changed (2026-12-27):** only Chạm Ghép is ported now. The owner, in chat: "ta chi port game chạm ghép thôi nhé".
  Ghép Khối and Lấp Ô are set aside ([P3 log](plans/p3-mvp/log.md)).

### Q-008: Where things stood in v1

- **Status:** resolved (2026-12-14). Option 1, closed as historical: [ADR-0009](decisions/0009-private-app-for-friends.md)
  §1 removed public pages, so `/` is the closed entry page and nothing depends on what v1 had finished there (master,
  2026-12-14, under the owner's word in the [P1 log](plans/p1-product-reframe/log.md)).
- v1's "Where things stand" table in `surfaces.md` contradicts the rows above it and the surface-v2 log. The
  extraction treats ADRs and plan logs as more recent. Does anything in the rebuild depend on settling this, or can it
  be closed as historical?
- **Options** (added 2026-12-07 by a `builder` for P1):
  1. **Close as historical.** The rebuild specifies `/` from the P1 verdicts, not from v1's state (AGENTS.md: the v1
     PRD is an input, not the spec).
  2. **Settle it** by reading v1's surface-v2 log and ADRs. Costs a scout run; its answer would change no P1 verdict
     `[A]`.
- **Proposal:** option 1. No P1 proposal depends on what v1 had finished on `/`; the triage of v1 PRD §5.3 takes the
  ADRs as the source, as the extraction did (v1 PRD §22.8).

### Q-009: Where does prod run?

- **Status:** resolved (2026-12-07). Prod runs on k3s, operated by the infra team. This repo delivers images and a
  Helm chart, and local dev uses Docker Compose. See ADR-0005.
- **Raised:** 2026-12-07, master, while drafting ADR-0002.
- The reference deploy can be Docker Compose with Caddy, or the k3s this machine already runs (v1 used
  Kubernetes/Helm with Caddy). Which host runs prod, and is it shared with other projects? This decides the deploy
  ADR.

### Q-010: Will third parties build games?

- **Status:** open, left open deliberately (2026-12-14): no owner word settles it. Games stay first-party (ADR-0002).
  It reopens before the first game built by anyone outside the owner's control, with an ADR.
- **Raised:** 2026-12-07, master, while drafting ADR-0002.
- The v1 PRD names "game creators, human or AI" (§10). If people outside the owner's control can ship a game, its
  pure rules module cannot run in the API process: `node:vm` is not a security boundary `[T]`, so it would need
  process-level isolation. Until this is answered, ADR-0002 allows first-party rules only.
- **Options** (added 2026-12-07 by a `builder` for P1):
  1. **First-party only, for good.** Written into `vision.md` as a non-goal. Games still come from the owner's own
     agents (v1 PRD §1 item 4).
  2. **First-party for now; reopen with an ADR before the first outside game.** Today's ADR-0002 rule. Outside games
     would then need process-level isolation for rules, a review step and conformance as a gate.
  3. **Open to outside creators soon.** Isolation, a review queue, licences and moderation for creators become work
     before rooms and ranked runs can host their rules.
- **Proposal:** option 2. It costs nothing now, leaves the door open, and no source asks for outside creators beyond
  v1's wording "game creators, human or AI" (v1 PRD §10) `[A]`.

Q-011 to Q-021 were raised on 2026-12-07 by the K7 builder while drafting the
identity spec. ADR-0009 (2026-12-13) resolved or dropped most of them; the [identity spec](architecture/identity.md)
lists those still open.

### Q-011: Child profiles and the age gate

- **Status:** resolved (2026-12-13). Dropped: no child profiles and no age gate; one profile per person. See
  [ADR-0009](decisions/0009-private-app-for-friends.md).
- **Raised:** 2026-12-07, K7 builder, identity spec §2.1; v1 PRD L130, L319, L350–363. Depends on Q-001.
- v1 had child profiles (an age band, never an account), a 16+ confirmation at sign-up, an age-filtered catalog,
  "play with outsiders" off by default, and under-16 device profiles continuing with a parent's permission. Does the
  rebuild keep child profiles? If so: which age bands, how age is stated or checked at sign-up, and how a parent
  confirms permission for an under-16 device profile?
- Options: (1) no child profiles, 16+ confirmation only; (2) v1's child profiles as they were; (3) a reduced set.

### Q-012: Registration modes and sign-in method switches

- **Status:** resolved (2026-12-13). One mode: a profile is created only with an owner's invite code; no sign-in methods
  to switch. See [ADR-0009](decisions/0009-private-app-for-friends.md).
- **Raised:** 2026-12-07, K7 builder, identity spec §4.3, §4.7; v1 PRD L330–331. Related to Q-004.
- v1 let the operator set registration to open, invite-code only or closed at run time, and switch each sign-in
  method off. Does the rebuild keep these switches? Switching a method off also changes which "ways in" count when a
  user unlinks a provider or removes a password (spec §4.7).

### Q-013: Proof of work before an email code, and the daily ceiling of wrong codes

- **Status:** resolved (2026-12-13). Dropped: there are no email codes. See
  [ADR-0009](decisions/0009-private-app-for-friends.md).
- **Raised:** 2026-12-07, K7 builder, identity spec §6; v1 PRD L332, L389. Extended in review round 2 (2026-12-07).
- v1 had optional proof of work before an email code was sent, behind a console switch, with a 5-minute token. Keep
  it? If so, it is built on `node:crypto` (no library in ADR-0004 covers it), and its cost on a weak phone needs a
  budget.
- The v1 limits allow about 600 guesses a day at one address's 6-digit code. The spec adds a ceiling of wrong codes
  per address per day; the default is 25, after which no code is issued for that address until the window ends.
  A stranger can trip that ceiling for someone else's address and block their email-code sign-in for the day.
  Which number, and what happens at the ceiling?
- Options: (1) keep the ceiling and refuse codes (the default); (2) at the ceiling, require proof of work instead of
  refusing; (3) a different number or window.

### Q-014: Single-factor player accounts against ASVS level 2

- **Status:** resolved (2026-12-13). The optional account is a passkey, after M0. At M0 the device credential is
  the only factor, a gap the identity spec accepts for a private app. See
  [ADR-0009](decisions/0009-private-app-for-friends.md).
- **Raised:** 2026-12-07, K7 builder, identity spec §9 (ASVS 5.0 V6.3.3, V7.1.1).
- ASVS 5.0 level 2 asks for multi-factor authentication or a documented rationale. Player accounts sign in with one
  factor (email code, password or OAuth), and NIST SP 800-63B-4 says email "SHALL NOT be used for out-of-band
  authentication". Which target applies to players?
- Options: (1) accept single factor for players with the rationale in the spec (low-value data, step-up for every
  account change); (2) offer optional TOTP or passkeys to players; (3) target ASVS level 1 for players and level 2 for
  the console and Studio.

### Q-015: Breached-password check

- **Status:** resolved (2026-12-13). Dropped: there are no passwords. See
  [ADR-0009](decisions/0009-private-app-for-friends.md).
- **Raised:** 2026-12-07, K7 builder, identity spec §4.4 (ASVS 5.0 V6.2.12).
- ASVS level 2 asks that new passwords be checked against breached passwords. Options: (1) a call to the Have I Been
  Pwned range API (sends the first 5 hex characters of a SHA-1; an outside service on the sign-up path); (2) a larger
  list bundled with the API; (3) none, recorded as a gap.

### Q-016: Staff and Studio identities, TOTP enrolment and recovery, and the setup token

- **Status:** open, left open deliberately (2026-12-14). Under [ADR-0009](decisions/0009-private-app-for-friends.md)
  §4 the only staff is the owner, acting through commands ([identity §4.6](architecture/identity.md#46-owner-commands-k8b));
  the console and the Studio are LATER ([P1 plan](plans/p1-product-reframe/plan.md)). It reopens with the packet that
  builds the console or the Studio.
- **Raised:** 2026-12-07, K7 builder, identity spec §2.1, §4.9; v1 PRD L133–134, L151, L614, L683–686. Extended in
  review round 2 (2026-12-07).
- Are console staff and Studio members ordinary accounts with roles, or separate identities? Does Studio sign-in
  require TOTP, or only approvals (v1 L614)? What proves console step-up level 2? How does a staff member who lost
  their TOTP device get back in (ASVS V6.4.4), and are there backup codes? How is the first owner's one-time setup
  token issued (v1 L686)?
- TOTP enrolment needs a one-time token issued when a staff role is granted. How does it reach the person (shown once
  to the granting staff member, or emailed), and how long is it valid? The default is shown once, valid 24 hours.
- After 20 consecutive wrong TOTP codes, TOTP sign-in is disabled until another staff member restores it. Who may
  restore it, and what if the account is the only owner?

### Q-017: Profile PIN against manage PIN

- **Status:** resolved (2026-12-13). Dropped: there are no PINs. See
  [ADR-0009](decisions/0009-private-app-for-friends.md).
- **Raised:** 2026-12-07, K7 builder, identity spec §4.8; v1 PRD L128, L352–353, L386–387.
- v1 names a 6-digit manage PIN (step-up level 1, guarding profile management and the switch from a child's profile
  to an adult's) and an optional 4-digit profile PIN, which is only "rate-limited". What does the profile PIN guard,
  and is it still needed?
- v1 does not say what step-up level 1 means for an account with no manage PIN set. The default asks for the proof of
  level 2 (password or email code). Should setting a manage PIN be required instead, or should level 1 be skipped?

### Q-018: Move or merge a device profile

- **Status:** resolved (2026-12-13). Dropped: one profile per person, so nothing moves or merges; a device switching
  profile sets the old one's unpushed saves aside. See [ADR-0009](decisions/0009-private-app-for-friends.md).
- **Raised:** 2026-12-07, K7 builder, identity spec §3.4, §4.5; v1 PRD L340.
- v1 says "a merged id stays reachable as an alias", but not when a device profile is merged into an existing profile
  instead of moved in with its own id. Is merge offered (always, or only when the account already has 5 profiles)?
  How do saves and scores of the two profiles combine? The second part belongs to the `saves` and `runs` specs.

### Q-019: Can a first OAuth sign-in create an account?

- **Status:** resolved (2026-12-13). Dropped: there is no OAuth. See
  [ADR-0009](decisions/0009-private-app-for-friends.md).
- **Raised:** 2026-12-07, K7 builder, identity spec §4.6; v1 PRD L323–327.
- v1 lists Google, GitHub and generic OIDC as ways to sign in, linked by subject, never by email. It does not say what
  happens when an unknown subject signs in.
- Options: (1) no: show "not linked" and offer email-code sign-in, then link in settings; (2) yes, but only after an
  email code to an address the user types, so the provider's email is never trusted; (3) yes, trusting the provider's
  verified email (rejected by the spec's threat model, TH-02).

### Q-020: The 7 days before an account is deleted

- **Status:** open, left open deliberately (2026-12-14). ADR-0009 removed email accounts; a profile is deleted at once
  ([identity §4.5](architecture/identity.md#45-delete-a-profile-retention-k8-k8b)). It reopens if the privacy notice
  (before the first invite) needs a delay, or a player asks to undo a deletion `[A]`.
- **Raised:** 2026-12-07, K7 builder, identity spec §4.12; v1 PRD L342–344.
- v1 deletes an account 7 days after the request, then waits for an admin. During those 7 days: can the user sign in
  and cancel? Do sessions end at the request? Do the account's profiles stay on boards and at tables?
- The default until answered: sessions end at the request, there is no cancel, and the account behaves like a
  suspended one (no way in; sign-in attempts answered as for an unknown address).

### Q-021: Per-IP limit on device creation under carrier-grade NAT

- **Status:** resolved (2026-12-13). Dropped: no limit keys on IP and no IP is stored; invite and link codes are the
  gate. See [ADR-0009](decisions/0009-private-app-for-friends.md).
- **Raised:** 2026-12-07, K7 builder in review round 2, identity spec §6 (device creation, built in M0).
- Creating a device profile needs no account, so device rows are limited per IP to stop floods. Carrier-grade NAT is
  common on mobile networks in Vietnam `[A]`, so many real players can share one IPv4 address, and a school or café
  can too. The default is 30 new devices per hour per IPv4 address or IPv6 /64. When the limit is hit, the Play app
  keeps playing locally and retries later, so a player loses nothing but the server copy for a while. Which number?
- Options: (1) keep 30/h; (2) a higher number for IPv4 only; (3) no per-IP limit, relying on the 90-day clean-up and
  a global ceiling.

### Q-022: Which PostgreSQL major does prod run?

- **Status:** resolved (2026-12-13). Option 1: prod's PostgreSQL 18.7, found by fact (below); dev and tests run
  the same version. The owner, in chat: "D2 yes".
- **Raised:** 2026-12-07, master, packet K2 (local dev stack).
- Prod's PostgreSQL belongs to the infra team (ADR-0005), so the major version is theirs. Dev (Compose) and tests
  (Testcontainers) should run the same major, so features and migrations behave the same.
- Options: (1) the infra team's current major; (2) the newest stable major, pinned in `deploy/compose/compose.yaml`.
- The default until answered: (1), prod's PostgreSQL 18.7, pinned in `deploy/compose/compose.yaml` as
  `postgres:18.7-trixie`; Testcontainers uses the same image tag.
- **Answer found** (master, 2026-12-13, by fact): checked in the infra repository `vinetic-spaces/infra` at commit
  `1175f31`. Prod runs PostgreSQL 18.7 on a shared CloudNativePG cluster, image
  `ghcr.io/cloudnative-pg/postgresql:18.7-system-trixie` (`system/data/postgres/base/cluster.yaml:21`). Tò He has its
  own database and role `tohe`, with `connectionLimit: 10`, and no extensions
  (`system/data/postgres/overlays/production/tohe-database.yaml:1-19`). Dev and tests now run `postgres:18.7-trixie`
  ([development guide](guides/development.md#postgresql-version)); the connection budget is in the
  [architecture overview](architecture/overview.md#data-and-migrations). The infra repository's ADR says a move to
  PostgreSQL 19 waits for 19.2 and for the operator's support.

### Q-023: How the hub binds a game session to one document

- **Status:** resolved (2026-12-07). Option 1, a `MessagePort` transferred in `init`. See Game Contract §6.2.
- **Raised:** 2026-12-07, `reviewer` of K4 (finding H2); Game Contract §6.2.
- A sandboxed game frame can still navigate itself (HTML spec, sandboxed navigation browsing context flag). The new
  document keeps the opaque origin and the same `WindowProxy`, so it passes the hub's `event.source` check, and the
  hub's posts to `"*"` reach it. A page the game links to could then post `save` and overwrite the player's save.
- Options:
  1. **A `MessagePort` transferred in `init`.** All traffic after `init` uses the port, which stays with the document
     that received it. Recommended by the reviewer and the master. The SDK and the hub both change; the browser
     behaviour is `[U]` until K10 checks it.
  2. **End the session on the iframe's second `load` event.** Smaller change, but the new document's scripts can post
     before `load` fires.
- The default until answered: option 1, built when K5 (the hub) starts, before any game build ships. Changing the
  transport after a game ships would need a new protocol number.
- **Resolution:** the owner accepted option 1 with the rest of the M0 packets, 2026-12-07: "ok hết, merge và làm đi".
  The SDK and the hub move to the port in K5, inside protocol 1, before any game build ships; K10's probe records the
  browser behaviour. Logged in [the M0 log](plans/m0-walking-skeleton/log.md).
- **What K10's probe found** (2026-12-13; the probe "self-navigation and a transferred MessagePort" in
  `packages/game-kit/conformance/browser.spec.ts`, which asserts the first five points in each browser):
  - **Chromium 159** (Playwright 1.65.2, local run): the game's first document received the port in a message from
    `window.parent` and posted on it; the hub got that message on its end. The frame then navigated itself. The new
    document's messages to the parent had origin `"null"` and passed the `event.source` check. Nothing arrived on the
    hub's end of the port after the navigation, and the hub's post on the port never reached the new document. The
    hub's end of the port got no `close` event within the probe's 0.5 s, so a hub cannot count on that event to notice
    the navigation.
  - **WebKit 27.2** (Playwright 1.65.2, CI's `conformance` job, run 49073577905, 2026-12-13; not run locally, because
    the development host lacks WebKit's system libraries): the same as Chromium. The first document's message reached
    the hub on the port; after the frame navigated itself, the new document (origin `"null"`, passing the
    `event.source` check) sent nothing on the port and received nothing from it; the hub's end got no `close` event.

### Q-024: How does a game opened once play offline?

- **Status:** resolved (2026-12-13). Option 3, one origin per game under the players' domain (`<id>.games.<domain>`).
  See [ADR-0008](decisions/0008-one-origin-per-game.md).
- **Raised:** 2026-12-07, master, from the P1 verdict on v1 PRD §5.5 (a game opened once plays offline at MVP) and the
  spike in [the offline game files note](research/2026-12-07-offline-game-files.md).
- Facts, measured in Chromium 159 and WebKit 27.2 with `games/hello` (the note, §3–§4): a game in
  `sandbox="allow-scripts"` has an opaque origin, and no service worker serves it, neither the hub's nor one on the
  games host. The HTTP cache (`immutable`) served it offline, with no guarantee. Two approaches played it offline in
  both engines: the hub storing and inlining the game in `srcdoc`, and a per-game origin with `allow-same-origin` and
  the game's own service worker.
- Options (costs and risks in the note, §5–§6):
  1. **HTTP cache only.** No change; no guarantee, so "offline" is best effort.
  2. **The hub stores and inlines the game** (A3). Keeps the opaque-origin sandbox. Every game build must be one
     module graph with its assets inlined and must not fetch its own files; the CSP moves into a meta tag, which
     cannot carry `sandbox` or `frame-ancestors` and needs `script-src data:`; online and offline paths differ unless
     the hub always inlines.
  3. **A per-game origin** with `allow-same-origin` and the game's own service worker (B), on **a registrable domain
     of its own** (`<id>.<games domain>`), so a game cannot toss cookies to the players' host. Games keep the normal
     web platform (WebAssembly, audio, fetching their own files) and a header CSP. The browser no longer enforces
     "persist only through `save()`"; the conformance kit checks it instead. Needs an ADR (ADR-0002 shape, Game
     Contract G4, §6, §11), a second domain with wildcard DNS and TLS from the infra team, and a service worker the
     SDK or kit provides.
  4. **Offline game files after MVP.** Option 1 as a free bonus, not promised; decide 2 or 3 with more data. Reverses
     the §5.5 verdict.
- **Proposals:**
  - The spike's `builder`: option 2, after measuring on a real iPhone and a bigger game; option 3 as the fallback.
  - The master: option 3 `[A]`. Option 2 puts a build rule on every future game, which works against "technology
    freedom for each game" (vision) and against engines that ship WebAssembly; option 3 is the platform's normal
    model, with one code path. Its cost is mostly delivery (a domain, a wildcard certificate), paid once. The lost
    browser guarantee concerns where a game keeps its own state, not the hub's data: the game stays cross-origin to
    the hub and sandboxed from navigation and pop-ups. Games are first-party (Q-010).
- **Until answered:** K5's packet waits for it, because the hub's frame and the games host depend on it. M0 needs no
  offline game files (its done-when loads the game online, then saves offline), so nothing built so far changes.

### Q-025: Is the origin private file system storage a game may use?

- **Status:** resolved (2026-12-13). Option 1, forbidden. The owner, in chat: "Q-025 cấm OPFS" (Q-025: forbid
  OPFS). The contract (§11) names it, and the kit fails a game that calls it.
- **Raised:** 2026-12-13, by the `reviewer` of K5a.
- The Game Contract (§11) lets a game keep data only through `save()`, and the kit fails a game that writes cookies,
  `localStorage`, IndexedDB or cache entries outside its own files. The origin private file system
  (`navigator.storage.getDirectory()`) is not on that list. Since K5a the kit records a call to it and reports it as a
  fact, without failing the game.
- **Options:**
  1. **Forbidden, like the others.** The kit fails it. Keeps one rule: a game's data lives in `save()`.
  2. **Allowed as a cache** that the game can lose at any time, never for progress.
- **Proposal:** option 1 `[A]`: first-party games do not need it, and one rule is easier to check. It changes the
  contract (T3), so it needs the owner's call.

### Q-026: Does Phaser 4 enter the catalog for the ports?

- **Status:** resolved (2026-12-19). Option 1, no Phaser. The owner, in chat: "ok theo đề xuất hết, merge PR 34 đi". `game-ui` carries the canvas kit
  ([P3 plan](plans/p3-mvp/plan.md), M3).
- **Raised:** 2026-12-19, master, packet [research-port](plans/p3-mvp/packets/research-port.md).
- Ghép Khối and Chạm Ghép were Phaser 4 games in v1; Lấp Ô was DOM only. Facts and measurements are in
  [the port research](research/2026-12-19-v1-port.md).
- **Options:**
  1. **No Phaser.** A small shared canvas kit in `game-ui` (M3); the two views are rewritten on it.
  2. **Phaser 4 in the catalog**, through an ADR; the views are copied nearly as they are.
- **Proposal:** option 1. Phaser adds about 430 KB gzip to each Phaser game and 2.4–4.0 s to a first visit on a slow
  link in the measurement, for a slice of it a small kit covers.

### Q-027: Covers and hooks on the shelf's cards

- **Status:** resolved (2026-12-19). Option 1, in packet `contract-theme-settings`. The owner, in chat: "ok theo đề xuất hết, merge PR 34 đi".
- **Raised:** 2026-12-19, master, packet [spec-play-look](plans/p3-mvp/packets/spec-play-look.md).
- A card would show a picture and a one-line hook, as v1 planned (v1-ADR-0057). The manifest has neither; adding two
  optional fields (`cover`, `hook`) changes the Game Contract (T3).
- **Options:** 1. add them in packet `contract-theme-settings` (M3); 2. later, after the MVP.
- **Proposal:** option 1. Until then, [the look](architecture/look.md) §5 gives each card a colour band.

### Q-028: The interface font

- **Status:** resolved (2026-12-19). Option 1, Be Vietnam Pro. The owner, in chat: "ok theo đề xuất hết, merge PR 34 đi".
- **Raised:** 2026-12-19, master, packet [spec-play-look](plans/p3-mvp/packets/spec-play-look.md).
- **Options:** 1. Be Vietnam Pro, self-hosted (SIL OFL 1.1), as v1 (v1-ADR-0049): about 67 KB once, then cached;
  2. the system font: nothing to load, renders Vietnamese well on current phones.
- **Proposal:** option 1.

### Q-029: Keep v1's repository until the ports are done?

- **Status:** resolved (2026-12-19). Option 1, archive now, delete after M6. The owner, in chat: "ok theo đề xuất hết, merge PR 34 đi". The
  [runbook](ops/prod-cutover.md) step 9 says so.
- **Raised:** 2026-12-19, master, packet [research-port](plans/p3-mvp/packets/research-port.md).
- The runbook's step 9 deletes `vinh466/tohe-play` (owner, 2026-12-19). The ports (M4–M6) read its games' rules,
  content and tests, and the look spec cites v1's voice guide and ADRs (v1-ADR-0013, v1-ADR-0049, v1-ADR-0057), which
  are not in `archive/v1/`.
- **Options:**
  1. **Archive the repository now, delete it after M6.**
  2. **Delete it as planned**, after copying what the ports and specs cite into `archive/v1/` (the three games'
     `SPEC.md`, `src/` rules and content and tests; the voice guide and the three ADRs). The repository is public, so
     that code becomes public.
  3. **Delete it as planned**, and port from the master's memory of the research only.
- **Proposal:** option 1: nothing becomes public, and the runbook changes in one row.
- **Changed (2026-12-27):** M6 is set aside, so the repository stays archived until the owner says no other v1 game will
  be ported `[A]`.

### Q-030: Show the "open in a browser" card on the entry screen too?

- **Status:** resolved (2026-12-19). Option 1, [the look](architecture/look.md) §6. The owner, in chat: "ok theo đề xuất hết, merge PR 35 đi".
- **Raised:** 2026-12-19, master (the reviewer's finding), packet [play-look](plans/p3-mvp/packets/play-look.md).
- [The look](architecture/look.md) §6 puts the in-app card ("Mở bằng trình duyệt") on the shelf only. A new player
  who opens an invite inside Zalo or Facebook lands on `/play/join` and must sign in with Google before reaching the
  shelf. Google refuses sign-in in embedded browsers (its `disallowed_useragent` error) `[A]`: not checked on a phone
  here. So that player may be stuck before the card can help.
- **Options:**
  1. **Show the in-app card on `/play/join` too**, above the sign-in button, with the same copy and **Chép link**.
  2. **Leave it on the shelf only**, and check on a phone first whether Google's refusal really happens in Zalo.
- **Proposal:** option 1: it costs one component already built, and the invite link is the way most players arrive.

### Q-031: Which look does the hub take?

- **Status:** resolved (2026-12-28). Options 1 and 7 together.
- **Raised:** 2026-12-28, the owner, in chat: "tôi muốn hub trông hiện đại thu hút hơn (style hiện giờ cũng trong AI slop quá, có
  cách định chuẩn lại k)" (I want the hub to look more modern and attractive; the style now looks too much like AI slop; is
  there a way to set a standard again?).
- **Why it looks so:** cream paper, brick red, a dark outline and a hard offset shadow are what design models draw by default
  `[A]`, and every part has the same box, so the games' pictures come last.
- **What all options share** `[A]`: neutral greys, colour only from the games; no outlines, no offset shadows, no gradients; one
  corner size for each kind of thing; the "Tò He" name small. Each game brings a 3D object, drawn under the same light on one
  flat colour, whole inside its frame.
- **Options**, drawn on flow A for a phone and a computer, light and dark:
  1. **Stage:** the last game fills the first screen in its own colour; the others are square pictures below.
  2. **Blocks:** a wall of colour without gaps, heavy type.
  3. **Objects:** each game is a thing on a quiet table, without a box.
- **First proposal:** option 1. It holds with one game and with fifty, and works in light and dark. 2 is the loudest and tires with
  many games; 3 depends most on each object being well made.
- **The owner's answer**, 2026-12-28, in chat, after running the hub (still the old look; none of the options is built): "UI hub vẫn
  trông slop lắm, tham khảo về https://github.com/nextlevelbuilder/ui-ux-pro-max-skill cho tôi gợi ý thểm về styles nhé"
  (the hub still looks like slop; look at that repository and suggest more styles). And: "hub và game k cần chúng styles đâu,
  hub sẽ là 1 space, các game sẽ tự quyết 1 space" (the hub and the games need no shared style; the hub is one space, each game
  decides its own): [REQ-GAMES-020](product/requirements/games.md).
- **From that repository** (a catalogue of 89 styles) come ideas, not colours: its palette for games, violet and rose on near-black,
  is another default of design models `[A]`.
- **More options**, on flow A, for a phone and a computer. In 4 and 5 each game draws its own picture and its own lettering:
  4. **Cartridges:** the hub is a quiet machine; the last game is plugged in, the others lie below, each with its own label.
  5. **Posters:** a bare wall, and one poster for each game.
  6. **One world:** a 3D place where each game is an island.
  7. **Cinema:** black, the last game's picture across the screen, rows below, as film services do.
- **Proposal:** option 4 `[A]`. It is one space with one idea of its own, it lets each game be itself, and its grid holds fifty games.
  5 is the simpler second choice and needs the same pictures from the games. 6 shows few games at once and runs 3D in the
  hub; 7 is the most common look and stands or falls with large pictures.
- **How the standard is kept** `[A]`: [the look](architecture/look.md) is rewritten with what is allowed and what is forbidden; a check fails
  colours, shadows and corners written outside the tokens; each change shows its pictures from `pnpm lab shots`; a game's
  picture comes from one shared light and camera.
- **Resolution:** the owner, 2026-12-28, in chat: "hub kiểu "Sân Khấu" "Phòng chiêu" nhé tôi rất ưng nó" (the hub in the manner of "Stage"
  and "Cinema"; I like it very much). Read as one look `[A]`: the last game fills the first screen with its own picture and
  its own lettering, and the others stand below; the page around it is light or dark with the theme. Packet `shelf-continue`.

### Q-032: Which picture and camera does Thủ Thành take?

- **Status:** resolved (2026-12-28). Picture 2 and its variants; the camera at 52°.
- **Raised:** 2026-12-28, the owner, in chat: "cơ bản ThuThanh chạy được, nhugnw bạn có kế hoạc gì về đầu tư góc nhìn, đồ họa,... chưa"
  (Thủ Thành basically runs, but is there a plan to invest in the camera angle, the graphics and so on?).
- **Tried** in a scratch folder, on the real map, with one real fight, in Three.js and without any model from others.
- **Picture:**
  1. **Diorama by day:** toy-like models, warm sun, water around the land. The easiest to read.
  2. **Night with lamps:** the same models with other colours and lights; the towers light the road.
  3. **Comic:** ink outlines and four colours. The most unusual; enemies are harder to tell apart.
- **Camera**, with the farthest cell measured on a board of 412 × 640 px that shows the whole map:

  | Angle | Farthest cell | For |
  | --- | --- | --- |
  | 60° (now) | 53 × 52 px | The easiest to tap; looks like a map |
  | 52° | 50 × 43 px | Shows the towers' bodies; the whole map still fits |
  | 45° | 44 × 32 px | Too small to tap, unless the player zooms in about 1.4 times |

- **Proposal** `[A]`: picture 1 first, and 2 as a later map, since only colours and lights change. Play at 52°, zoom to 45° with two
  fingers, and let the camera move by itself only for seconds: the opening, a boss, a win; never with reduced motion.
- **Not known:** the frame rate on a phone. The trial makes about 1,800 draw calls, shadows included, because nothing in it is
  instanced; the game must instance its parts as it does now, and be measured on a phone before more is added.
- **Resolution:** the owner, 2026-12-28, in chat: "đòng ý camera 52 nhé, tôi thích cái dồ họa của đêm có đèn mà bạn demo, giữ phong cách
  này mà cho ban ngày hay các biến thể đc thì tốt" (the camera at 52°; I like the night with lamps; keep that style, and it would
  be good to have it by day and in other variants). So the style is one, lamps, deep colours, long shadows, and the hour changes:
  day, dusk, night, snow `[A]`. Packets `td-look` and `td-camera`.

### Q-033: By which rules do two or three hold the keep together?

- **Status:** resolved (2026-12-28). Option 3.
- **Raised:** 2026-12-28, by the owner's idea of zones (REQ-GAMES-019).
- **Settled by the owner:** a zone for each player, two gates in each, all flowing to one main place; each player's own economy and
  own towers.
- **Found in a trial with bots** ([the note](research/2026-12-28-co-op-zones.md)): with zones fully apart, a team loses where its weakest
  player would lose alone.
- **Options:** 1. fully apart; 2. a common ring around the keep; 3. the ring, and up to 3 guest towers in each friend's zone.
- **Proposal:** option 3 `[A]`, with 20 shared lives for each player, no gifts of gold at first, and the gates of someone who drops
  closed until they are back.
- **Resolution:** the owner, 2026-12-28, in chat, of the change that carried this proposal (#45): "kế hoạch #45 tốt, merge tất cả đi"
  (the plan in #45 is good, merge everything). Read as accepting option 3 with its details, as tried and not yet played by
  people `[A]`. The room stays an ADR of its own before M10.

### Q-034: What do we refactor before growing, and which packages come in?

- **Status:** resolved (2026-12-28). Option 2, once research and brainstorming are done.
- **Raised:** 2026-12-28, by the owner: "trước khi mở rộng tôi muốn ta review lại toàn cảnh lẫn đi sâu nhé, có thể sẽ refactor để tối ưu nhé"
  (before we grow I want the whole picture and the depths reviewed; perhaps we refactor).
- **Found** ([the note](research/2026-12-28-engines-and-growth.md)): the platform holds. Thủ Thành's rules know one map, one road and one
  list of waves; its view draws a tower it does not know as a cannon; the shared sound has eight fixed names and plays no recording.
- **Options:** 1. grow on today's code, and change it as each need comes; 2. five small packets first, features after; 3. move to a
  larger engine (Babylon, PlayCanvas), 2 to 2.6 times the size of Three.js, with the game written again.
- **Proposal** `[A]`: option 2, in the order `td-levels`, `td-parts`, `game-sound`, `game-frame`, then `game-delivery` with `game-ui-frame`. No new
  package now. Later, each when a packet needs it and with the owner's word: a model loader (`GLTFLoader` and meshopt, part of
  Three.js) with the first model from Blender; three.quarks if our own particles fall short; a physics engine only for a game
  about physics.
- **Resolution:** the owner, 2026-12-28, in chat: "tất nhiên sẽ dọn nền tốt , mà xong research và branstorming xong
  đã" (of course we clear the ground well, but first let research and brainstorming be done). So no game code changes
  before the owner has read the round on large maps and co-op.

### Q-035: Is light a rule of Thủ Thành?

- **Status:** resolved (2026-12-28). Option 1.
- **Raised:** 2026-12-28, by the [deep dive](research/2026-12-28-hex-defense-deep-dive.md) the owner asked for. The
  owner chose the night with lamps for its looks (Q-032); this asks whether it is also play.
- **The rule:** at night an enemy outside the light takes 70% of each hit. Lamps are a tower of their own; other towers
  light only the cell they stand on.
- **Found with bots:** two lamps in place of two towers raise the wins from 57 to 77 of 100, so a lamp is worth
  choosing. Other makers report both praise and "not that fun".
- **What it changes:** the hour belongs to the level, so the hub's dark theme no longer turns the map to night.
- **Options:** 1. a rule, first on one level (3, "Đồng tối"), and kept only if the owner finds it fun there; 2. looks
  only, as now.
- **Proposal** `[A]`: 1. If it fails, that level becomes an ordinary night, and nothing else rests on it.
- **Resolution:** the owner, 2026-12-28, in chat: "rất hay, giữ nhé" (very good, keep it). Light is a rule. Level 3
  now finds its numbers, no longer whether it stays `[A]`.

### Q-036: Whose models does Thủ Thành use?

- **Status:** resolved (2026-12-28). Option 2.
- **Raised:** 2026-12-28, by the owner: "lựa chọn thu viện, nguôn dồi dào để tạo game thu hút" (choose libraries, and
  rich sources to make an attractive game).
- **Tried**, all four in the same lamplight: our shapes drawn in code; KayKit's buildings (over 200, made for hexagons);
  KayKit's skeletons; Quaternius' monsters (50, moving). Both makers give them away as CC0: no fee, no credit asked.
- **Options:** 1. all drawn in code, as now: smallest, and every new thing is slow to make; 2. KayKit's buildings and
  Quaternius' monsters: 201 kB more to load, walking and falling included, seen in other games too; 3. our own models
  from Blender: nobody else has them, and someone must make them.
- **Proposal** `[A]`: 2, with our own keep and lamp, since those two are the game's face. The one rule of colour for
  each hour makes them ours. Skeletons only as the enemy at the end: from above they are hard to tell apart.
- **It brings** build-time packages, on the developer's machine only: `@gltf-transform/core`, `functions` and
  `extensions`, `meshoptimizer` (all MIT) and an image reader.
- **Resolution:** the owner, 2026-12-28, in chat: "dùng nguồn miễn phí và phù hợp nhé" (use free sources that fit). A
  free pack wherever one fits, KayKit and Quaternius first; our own shape only where none does, the keep and the lamp
  included `[A]`.

### Q-037: Two to three players, or up to four?

- **Status:** resolved (2026-12-28). Option 1: three at most.
- **Raised:** 2026-12-28. The list the owner brought says "Co-op online 2–4 người". The owner's earlier words, "hỗ trợ
  coop 2 và 3 người nữa", were read as two and three players, in the [vision](product/vision.md) and in
  [ADR-0014](decisions/0014-a-frame-for-many-games.md), decision 7; they can also mean two and three more, which makes
  four.
- **Found:** the maps, the room and the picture hold four. With four, 85 enemies walk at once, each player's part of the
  screen stays the same, and the waves need numbers of their own.
- **Options:** 1. two and three, as decided; 2. up to four, which changes the vision and ADR-0014.
- **Proposal** `[A]`: build the land and the room for four seats, open two and three first, and decide on the fourth
  after friends have played. Nothing is lost by waiting.
- **Resolution:** the owner, 2026-12-28, in chat: "tối đã 3 nhé" (three at most). The vision and ADR-0014 stand as
  they are; ADR-0015 has three seats.

### Q-038: Does Thủ Thành get open ground, where towers make the road?

- **Status:** resolved (2026-12-28). Option 2.
- **Raised:** 2026-12-28, by the list the owner brought: "cập nhật đường khi đặt tower, xử lý đường bị chặn" (change the
  way when a tower is placed, deal with a blocked way). Before, the owner fixed the road for the MVP: "cố định cho MVP".
- **Found:** it runs fast and no enemy is trapped. It is another game to learn: towers become walls, and the balance
  starts from nothing.
- **Options:** 1. fixed roads only; 2. open ground as a kind of level, after the first eight; 3. open ground in the MVP.
- **Proposal** `[A]`: 2. The rules keep the room for it: an enemy already asks its road where to go next.
- **Resolution:** the owner, 2026-12-28, in chat: "có nha" (yes), to the proposal of open ground after the first eight
  levels.

### Q-039: Does the road in co-op cross a friend's land?

- **Status:** resolved (2026-12-28). Option 2.
- **Raised:** 2026-12-28, by the owner: "về coop sẽ mang tính phối hợp và năng lực của đồng đội hơn" (co-op should rest
  more on working together and on what each teammate can do).
- **Found with bots** ([the note](research/2026-12-28-large-maps-and-co-op.md#7-co-op-whose-land-does-the-road-cross)):
  for two good players with a weak one, helping adds 20 wins of 100 when each keeps to their own land, and 72 when the
  last third of each road crosses the next friend's land.
- **Options:** 1. each road stays in its own land, as in Q-033; 2. the last third crosses the next friend's land, all in
  a ring: A's enemies end in B's land, B's in C's, C's in A's. The common ring around the keep, up to 3 guest towers and
  shared lives stay in both.
- **Proposal** `[A]`: 2, for two and three players.
- **Resolution:** the owner, 2026-12-28, in chat: "ok mọi thứ trông ổn nha" (ok, everything looks fine), of the boards
  that carried these proposals. Read as accepting each as proposed `[A]`: the last third of each road crosses the next
  friend's land.

### Q-040: How often may one weak player cost the game?

- **Status:** resolved (2026-12-28). Option 2.
- **Raised:** 2026-12-28, by the owner: "chấp nhận 1 người gà kéo trậnn thua" (it is fine that one weak player loses the
  game for all).
- **Found with bots:** two good players and a weak one, on option 2 of Q-039. The enemies' health is the dial:

  | Health | They help each other | Each alone |
  | --- | --- | --- |
  | × 0.75 | win 99 of 100 | 27 |
  | × 0.85 | 85 | 16 |
  | × 1 | 53 | 11 |

- **Options:** 1. gentle, × 0.75; 2. "Vừa" at × 0.85, and "Khó" at × 1 to choose; 3. × 1 only. Roles, where each player
  has two of the three towers, can come on top as a challenge: they make helping a must.
- **Proposal** `[A]`: 2, roles later. The result screen says where the enemies came through and what would have stopped
  them, never who is to blame.
- **Resolution:** the owner, 2026-12-28, in chat: "ok mọi thứ trông ổn nha" (ok, everything looks fine), of the boards
  that carried these proposals. Read as accepting each as proposed `[A]`: "Vừa" at × 0.85 and "Khó" at × 1, on that
  land; a third strength and other lands are in Q-047.

### Q-041: Which maps come first, and how large?

- **Status:** resolved (2026-12-28). Option 2.
- **Raised:** 2026-12-28, by the owner: "hỗ trợ map nhìu dạng hơn to nhỏ nhìu kiểu thử thách" (maps of more shapes,
  large and small, many kinds of challenge).
- **Found:** six kinds of map run on one engine at nearly the same cost. A long road makes a long game: 16 minutes in
  the valley, under 6 on the island.
- **Options:** 1. eight maps of one screen first, large ones later; 2. from small to large: the first three fit one
  screen, then hill, river, archipelago and valley; 3. large from the first level.
- **Proposal** `[A]`: 2. The first minutes teach the towers; moving about is the new thing of level 4.
- **Resolution:** the owner, 2026-12-28, in chat: "ok mọi thứ trông ổn nha" (ok, everything looks fine), of the boards
  that carried these proposals. Read as accepting each as proposed `[A]`: from small to large; how many is in Q-044.

### Q-042: How are maps made?

- **Status:** resolved (2026-12-28). Option 1.
- **Raised:** 2026-12-28, by the master, from the same trial.
- **Options:** 1. a short sketch in code, from which a program makes the land, checked by bots at once; 2.
  [Tiled](https://www.mapeditor.org/), a free editor with hexagons, for someone who draws by hand; it needs an importer
  of ours; 3. an editor of our own.
- **Proposal** `[A]`: 1 now; 2 the day the owner or a friend wants to draw maps. Both end in the same level file, so
  nothing is thrown away.
- **Resolution:** the owner, 2026-12-28, in chat: "ok mọi thứ trông ổn nha" (ok, everything looks fine), of the boards
  that carried these proposals. Read as accepting each as proposed `[A]`: a sketch in code; Tiled the day someone wants
  to draw.

### Q-043: How are borders and the chosen block drawn?

- **Status:** resolved (2026-12-28). Options 1 and 1.
- **Raised:** 2026-12-28, by the owner: "cần thể hiện ranh giớ giữ các vung người chơi thể hiện vùng của mình" (show the
  borders between the players' lands, and which is mine), and "hình ảnh chọn tile có thể là highlighed cái cục đó luôn
  k, hiện tại vẽ trên bề mặt thấy k hay" (could choosing a tile light up the whole block; drawn on the surface, as now,
  does not look good).
- **Tried** ([the note](research/2026-12-28-borders-campaign-and-bosses.md#1-borders)): six borders and four ways to
  mark a block, in day, dusk and night.
- **Options, borders:** 1. a glowing line on the ground in both players' colours, with two flags where a road crosses;
  2. the same with a low wall; 3. the whole land tinted; 4. a fence.
- **Options, block:** 1. it rises, lights up and has a bright rim; 2. it only lights up; 3. the ring of today.
- **Proposal** `[A]`: 1 and 1. The line is part of the ground's colour and costs no draw; the wall is strong but hides
  cells; the tint muddies autumn and snow.
- **Resolution:** the owner, 2026-12-28, in chat: "A1 B2 C1 D4 E1 F1 nha, tôi thấy mọi thứ tuyệt rồi đó" (A1 B2 C1 D4 E1
  F1, please; everything looks great to me), on the board that carried these proposals. A1: a glowing line with two
  flags where a road crosses; the chosen block rises, lights up and has a bright rim.

### Q-044: How many levels alone, and how do they grow harder?

- **Status:** resolved (2026-12-28). Option 2.
- **Raised:** 2026-12-28, by the owner: "đa dạng các map cho người chơi qua chế độ đơn, qua màn, tăng độ khó thử thách"
  (many different maps for playing alone, level after level, harder and more challenging).
- **Found:** sixteen lands are drawn as sketches and run. A machine finds how strong the enemies must be on each, so
  that an ordinary bot wins from 94 of 100 down to 45. Three strengths make the same land fit a new player and a good
  one.
- **Options:** 1. the eight levels planned before; 2. sixteen in four chapters, a boss at the end of each, given in two
  halves: chapters 3 and 4 after the owner has played 1 and 2; 3. sixteen at once.
- **Proposal** `[A]`: 2.
- **Resolution:** the owner, 2026-12-28, in chat: "A1 B2 C1 D4 E1 F1 nha, tôi thấy mọi thứ tuyệt rồi đó" (A1 B2 C1 D4 E1
  F1, please; everything looks great to me), on the board that carried these proposals. B2: sixteen levels in four
  chapters, given in two halves.

### Q-045: What becomes of the land of a friend who is missing?

- **Status:** resolved (2026-12-28). Option 1.
- **Settled by the owner:** 2026-12-28, in chat: "có thể lam dạng map đó hỗ trợ 3 người thì 3 vùng + 1 vùng chung neus
  cần, còn nêu vào trận thiếu người thì vùng đó thành vung chung nha" (a map for three has three lands, and a common one
  if needed; when a match starts with someone missing, their land becomes common). So no maps of their own for two.
- **Found with bots:** with the gates of the empty land closed, two good players win 0 to 15 of 100 on two of three
  lands; with the gates open, always. With the enemies at 0.9 of their health two win about as often as three.
- **Left to choose:** 1. the gates stay open, the enemies at 0.9 for two players and 0.7 for one, and the same from the
  next wave on when someone leaves in the middle, until they are back; 2. the gates close, as Q-033 has it.
- **Proposal** `[A]`: 1. It takes the place of that detail of Q-033.
- **Resolution:** the owner, 2026-12-28, in chat: "A1 B2 C1 D4 E1 F1 nha, tôi thấy mọi thứ tuyệt rồi đó" (A1 B2 C1 D4 E1
  F1, please; everything looks great to me), on the board that carried these proposals. C1: the land of a missing friend
  is common, its gates stay open, and the enemies have 0.9 of their health for two players and 0.7 for one. It takes the
  place of the closed gates of Q-033.

### Q-046: How do friends share the gold?

- **Status:** resolved (2026-12-28). Option 4.
- **Raised:** 2026-12-28, by the owner: "đảm bảo lượng tiền farm" (make sure there is enough money to earn). Read as:
  everyone can always build, and the level says how much there is in all `[A]`.
- **Found with bots:** the way of sharing decides what is fair, not who wins. The poorest of three, with a weak player
  among them, gets 58 to 75 of 100 of an even share when the last to strike takes all, and 87 to 92 with option 4. How
  much gold there is in all moves the wins more than anything else.
- **Options:** 1. who strikes last takes it, as in Q-033; 2. everyone alike; 3. by damage done; 4. half alike, half by
  damage done.
- **Proposal** `[A]`: 4. A building that earns (a mill) changed nothing in the trial and can wait.
- **Resolution:** the owner, 2026-12-28, in chat: "A1 B2 C1 D4 E1 F1 nha, tôi thấy mọi thứ tuyệt rồi đó" (A1 B2 C1 D4 E1
  F1, please; everything looks great to me), on the board that carried these proposals. D4: half to all alike, half by
  damage done.

### Q-047: How long and how hard is a game with friends?

- **Status:** resolved (2026-12-28). Option 1.
- **Raised:** 2026-12-28, by the owner: "người chơi cần có trình mới cùng nhau qua màn đc, có độ khó, nhìu boss, chọn
  chế đọ vô hạn, hữu hạn" (players need skill to get through together; difficulty, many bosses, endless or finite to
  choose).
- **Found with bots**, wins of 100 on the three lands:

  | | Vừa | Khó | Rất khó |
  | --- | --- | --- | --- |
  | three good players | 100, 100, 100 | 100, 100, 94 | 92, 51, 76 |
  | two good and a weak one, who help | 99, 80, 90 | 62, 51, 57 | 2, 14, 24 |
  | three ordinary ones, who help | 38, 56, 55 | 1, 18, 13 | 0, 1, 0 |

- **Options:** 1. twelve waves with a boss at 5, 9 and 12, 15 to 22 minutes, at these three strengths; and endless, with
  a boss every fifth wave and each wave a quarter stronger, 25 to 33 minutes; 2. shorter, eight waves with two bosses;
  3. only one strength.
- **Proposal** `[A]`: 1. Endless can be stopped and taken up again.
- **Resolution:** the owner, 2026-12-28, in chat: "A1 B2 C1 D4 E1 F1 nha, tôi thấy mọi thứ tuyệt rồi đó" (A1 B2 C1 D4 E1
  F1, please; everything looks great to me), on the board that carried these proposals. E1: twelve waves with a boss at
  5, 9 and 12, at three strengths, or endless.

### Q-048: Which achievements, and where do they live?

- **Status:** resolved (2026-12-28). Option 1.
- **Raised:** 2026-12-28, by the owner: "có thành tựu" (with achievements).
- **Options:** 1. about twenty, for getting on, skill, challenges, helping and endless; each player's own, on the device
  with the save; no points, no counting of enemies or days; 2. a long list with counting; 3. on the platform, for all
  games, seen by friends: it needs an addition to the contract, best together with boards (REQ-GAMES-014).
- **Proposal** `[A]`: 1; 3 when boards come. The list is in [the game's
  page](product/games/hex-defense.md#achievements).
- **Resolution:** the owner, 2026-12-28, in chat: "A1 B2 C1 D4 E1 F1 nha, tôi thấy mọi thứ tuyệt rồi đó" (A1 B2 C1 D4 E1
  F1, please; everything looks great to me), on the board that carried these proposals. F1: about twenty achievements,
  on the device with the save.

### Q-049: Where do the actions of a chosen cell stand?

- **Status:** resolved (2026-12-29). A setting, the player's; the base is option 1 `[A]`.
- **Raised:** 2026-12-28, by the owner: "có thể chọn tile thì show action trên và dưới cái đang chọn đc k" (when one
  chooses a tile, could the actions show above and below what is chosen).
- **Tried** ([the note](research/2026-12-29-acting-on-a-cell-and-last-forms.md#1-where-the-actions-stand)): four ways,
  with the same buttons and the same card, placed by one rule and measured at some 900 places on three screens. On a
  phone upright, for a free cell: 1 hides 28% of the road in reach and leaves the map still at 64 places of 100; 2 hides
  41% and leaves it still at 76; 3 hides 25%, still at 22; 4 hides nothing, still at 14, and the finger goes four times
  as far. No way is best at everything.
- **Options:** 1. above and below the block: what builds or raises above it; sell, aim and details below; the card with
  what one gets above all; 2. read above, press below: the card above, every button below, so the finger does not cover
  the block; 3. a ring around it; 4. the panel at the bottom, as in the game now.
- **Proposal** `[A]`: 1, the owner's own idea. The buttons are where the eye already is, a row moves along the edge of
  the screen where a ring cannot, and six towers fit on a phone in two rows. If the owner's hand hides too much on a
  real phone, 2 is one word in the same rule.
- **Resolution:** the owner, 2026-12-29, in chat: "xem demo rất tốt nha, các lựa chọn A B C D E F bạn suy nghĩ cho thành
  dạng có thể setting config thoe user theo map tùy đc nha" (the demo is very good; make the choices A to F into
  settings, by player and by map), on the trial that carried these proposals. Which base each has, and who sets which,
  is the master's reading: [the list](product/games/hex-defense.md#settings).

### Q-050: How does one act?

- **Status:** resolved (2026-12-29). A setting, the player's; the base is option 1 `[A]`.
- **Raised:** 2026-12-28, by the owner: "còn cần nghiên cứu thêm về HUD cho tương tác" (the screen for acting needs more
  research).
- **Found** ([the note](research/2026-12-29-acting-on-a-cell-and-last-forms.md#2-how-one-acts)): Kingdom Rush asks for a
  second touch on phones; Arknights slows time while one looks, but not when several play. Option 1 was tried in the
  scratch world, by a machine and not yet by a hand on a phone.
- **Options:** 1. the first touch shows what it will be, the second does it; a mouse shows by pointing and does it with
  one click; selling always takes two; alone, time runs at a fifth while something is looked at or a panel is open,
  never with friends; 2. one touch does it at once.
- **Proposal** `[A]`: 1. A wrong touch costs nothing, and what one pays for is seen first. 2 is faster by one touch, and
  with it nobody sees what a tower does before it stands.
- **Resolution:** with [Q-049](#q-049-where-do-the-actions-of-a-chosen-cell-stand), by the same words: a setting.

### Q-051: How does a tower say what it does?

- **Status:** resolved (2026-12-29). A setting, the player's; the base is option 1 `[A]`.
- **Raised:** 2026-12-28, by the owner: "các tower cần cách thể hiện nọi dung thông số chẳng hạn để player hiểu" (towers
  need a way to show what they do, their numbers for example, so that a player understands).
- **Tried** ([the note](research/2026-12-29-acting-on-a-cell-and-last-forms.md#3-what-a-tower-says)): the number is
  played by the game's own rules, not computed, so a bend of the road, armour and what frost does for its neighbours all
  count.
- **Options:** 1. three rows: how many of the next wave it is good for at this very cell, beside the towers around it,
  of a crowd, of those with armour, of the large ones; old to new when it is raised; the plain numbers one touch away
  under "Chi tiết"; 2. the plain numbers only: damage, speed, reach; 3. words only.
- **Proposal** `[A]`: 1. Nobody has to work out what 28 damage means against armour 12. Not known: whether people read
  the rows without being told how.
- **Resolution:** with [Q-049](#q-049-where-do-the-actions-of-a-chosen-cell-stand), by the same words: a setting.

### Q-052: Does a tower end in a last form, chosen from several?

- **Status:** resolved (2026-12-29). A setting, the map's; the base is option 1 `[A]`.
- **Raised:** 2026-12-28, by the owner: "nâng cấp mở rộng thêm dạng ultimate nhìu dạng (chọn 1) khi đủ level" (upgrades
  that go on into "ultimate" forms, several, choose one, once the level is enough). The owner asks for it; how many, and
  how final, is open.
- **Tried** ([the note](research/2026-12-29-acting-on-a-cell-and-last-forms.md#5-last-forms)): nine forms, three for
  each of the three towers, in the world and in the bots' lab. The list is in [the game's
  page](product/games/hex-defense.md#last-forms).
- **Options:** 1. three for each tower, one chosen at level 3, one price within a tower, kept to the end of the game;
  selling is the way out; 2. two for each; 3. none for now.
- **Found with bots:** each of the nine is worth its price (8 to 12% more health of the enemies held), and all together
  make a good player about a fifth stronger. Which one is chosen hardly matters yet.
- **Proposal** `[A]`: 1. Each of the three is meant for something else, a crowd, a straight stretch, a bend, a crossing,
  a boss, and looks and plays differently. With the numbers of now no choice is wrong, which suits a calm game; should
  the place decide more, *td-forms* makes each weaker away from its home. 2 is a third less to draw and to balance.
- **What it brings with it:** every level's number is found again with forms, the lands for friends first: there two
  good players and a weak one win 93 of 100 games instead of 67.
- **Settled later, whatever is chosen:** which level brings them. Each level has one new thing, and none of the sixteen
  names the forms yet.
- **Resolution:** with [Q-049](#q-049-where-do-the-actions-of-a-chosen-cell-stand), by the same words: a setting.

### Q-053: How many towers may take the same last form?

- **Status:** resolved (2026-12-29). A setting, the map's; the base is option 1 `[A]`. Only matters if
  [Q-052](#q-052-does-a-tower-end-in-a-last-form-chosen-from-several) is 1 or 2.
- **Raised:** 2026-12-29, by the master, from the trial.
- **Found with bots** ([the note](research/2026-12-29-acting-on-a-cell-and-last-forms.md#5-last-forms)): both are
  equally strong, and a game has about three forms either way, the first at wave 6. Free to repeat, a bot that chooses
  builds only Mắt Cú of the bow's three; with "once" it builds all three.
- **Options:** 1. each form once for each player: nine at most, with the three towers of now; 2. as many as one pays
  for.
- **Proposal** `[A]`: 1. It costs no strength, more kinds are seen in a game, and no form becomes the answer to
  everything. It is one word in a level, so it can be tried the other way. With friends each player has their own.
- **Resolution:** with [Q-049](#q-049-where-do-the-actions-of-a-chosen-cell-stand), by the same words: a setting.

### Q-054: May a player say whom a tower aims at?

- **Status:** resolved (2026-12-29). A setting, the map's; the base is option 1 `[A]`.
- **Raised:** 2026-12-28, by the owner: "có thể chọn action r show ra panel option/custom gì đó" (an action could open a
  panel with options or settings). Read as: a setting of the tower itself, and its aim is the first `[A]`. The game's
  page had it as LATER.
- **Tried** ([the note](research/2026-12-29-acting-on-a-cell-and-last-forms.md#6-whom-a-tower-aims-at)): "Ngắm" with
  nearest the keep, as now; the strongest; nearest the tower; the last of the line. Not measured, no bot uses it.
- **Options:** 1. it comes together with the last forms, because the same panel carries it; 2. later.
- **Proposal** `[A]`: 1. The panel is there by then, and it shows that a new setting is a new list and no new screen.
  Who never opens it plays as before.
- **Resolution:** with [Q-049](#q-049-where-do-the-actions-of-a-chosen-cell-stand), by the same words: a setting.

### Q-055: Does a game with other rules than the map's give lamps?

- **Status:** resolved (2026-12-29). Option 1.
- **Raised:** 2026-12-29, by the master, from making Q-052 to Q-054 settings.
- **Why it matters:** a level's strength is found by machines with the map's own rules. Without last forms it is harder,
  with "as many as one pays for" about the same.
- **Options:** 1. no: it is free play, said before it starts, and everything else counts as always; 2. yes, whatever the
  rules; 3. yes, but only when the rules chosen are harder.
- **Proposal** `[A]`: 1. A lamp then means the same for everybody, and nobody has to judge which rules are harder.
- **Resolution:** the owner, 2026-12-29, in chat, to the five proposals D1 to D5: "ổn nha, nói là MVP k phải là nhanh mà
  ẩu, và cần nghiên cứu thiết kế triển khai đủ chắc để mở rộng nữa nhé" (fine; an MVP does not mean fast and careless,
  and the research, design and building must be solid enough to grow). Read as yes to all five `[A]`; they named none to
  change.

### Q-056: How much of the numbers does one see before touching a setting?

- **Status:** resolved (2026-12-29). Option 1.
- **Raised:** 2026-12-29, by the owner: "nghiên cứu về cơ chế show damge khi gây sát thương cho quái (có thể bật tắt cho
  cấu hình yếu), giải pháp show DPS cho tháp/player" (research how to show damage on enemies, which a weak machine can
  switch off, and how to show DPS for towers and players).
- **Tried** ([the note](research/2026-12-29-numbers-settings-and-growth.md#2-numbers-over-enemies)): every hit, added
  up, only the blows that fell, none; a list that is open, small, only after a wave, or none.
- **Options:** 1. numbers added up, by themselves only the falls on a weak device; the meter small, one's own figure
  only, the list of all one touch away; 2. everything open from the start; 3. everything off until asked for.
- **Proposal** `[A]`: 1. One sees that a hit lands, and the map stays in sight.
- **Resolution:** with [Q-055](#q-055-does-a-game-with-other-rules-than-the-maps-give-lamps), by the same words.

### Q-057: Does the MVP bring a Studio, and for whom?

- **Status:** resolved (2026-12-29). Option 1, and 2 as a later step of the same Studio.
- **Raised:** 2026-12-29, by the owner: "có thẻ có cả studio" (perhaps with a studio).
- **Tried** ([the note](research/2026-12-29-numbers-settings-and-growth.md#4-a-studio)): one page that draws a level,
  lets machines play it and writes it to a file.
- **Options:** 1. yes, for the owner and the master, on the developer's machine, before the sixteen levels are drawn; it
  writes files into the repository; 2. from the start on the server with sign-in for makers; 3. after the MVP, levels
  are written by hand as sketches; 4. for every player, who then share levels with friends.
- **Proposal** `[A]`: 1, and 2 as a later step of the same Studio
  ([ADR-0016](decisions/0016-levels-as-packs-and-a-studio.md)). It pays for itself with the levels still to make, and
  needs no server. 4 asks for looking over what strangers' eyes will see, and is not decided here.
- **Resolution:** with [Q-055](#q-055-does-a-game-with-other-rules-than-the-maps-give-lamps), by the same words.

### Q-058: What does "centred on the server" mean for the game?

- **Status:** resolved (2026-12-29). Option 1.
- **Raised:** 2026-12-29, by the owner: "tập trung server, mở rộng ngang dọc được" (centred on the server, able to grow
  sideways and in depth).
- **Options:** 1. the server keeps whatever lasts, levels, saves, rooms and results, and checks a result afterwards; the
  phones play, so the game works without a network; it grows by roles and rooms
  ([ADR-0017](decisions/0017-grow-by-roles-and-rooms.md)); 2. the server plays every game and phones only show it:
  nothing to cheat, but a late answer to every tap and no play without a network.
- **Proposal** `[A]`: 1. It keeps [ADR-0015](decisions/0015-rooms-that-only-order.md), and nothing the owner asked for
  needs 2 so far. Hidden cards will, for their own game.
- **Resolution:** with [Q-055](#q-055-does-a-game-with-other-rules-than-the-maps-give-lamps), by the same words.

### Q-059: Where is the line of the MVP, and in which order?

- **Status:** resolved (2026-12-29). Option 1.
- **Raised:** 2026-12-29, by the owner: "xong ý trên thì tôi nghĩ đủ cho MVP r" (with that, I think it is enough for the
  MVP).
- **Options:** 1. everything specified so far and nothing more, in two parts: first alone and whole, sixteen levels with
  the local Studio; then with friends and levels from the server; 2. three levels alone, then friends at once, then the
  remaining levels; 3. all of it as one.
- **Proposal** `[A]`: 1. Each part can be played by itself, and co-op stands on bosses and forms that are already
  balanced. 2 shows playing together sooner, with fewer levels and numbers that will move once more. What comes up from
  now on goes to a list for later.
- **Resolution:** with [Q-055](#q-055-does-a-game-with-other-rules-than-the-maps-give-lamps), by the same words.

### Q-060: Who holds the screen while a game is played?

- **Status:** resolved (2026-12-30). Option 1.
- **Raised:** 2026-12-30, by the owner: "tôi muốn HUD sẽ hoàn toàn do game và phù hợp với game nhé" (I want the HUD
  to be wholly the game's and to fit the game).
- **Found** ([the note](research/2026-12-30-a-hud-of-its-own.md#6-what-the-hub-and-the-contract-would-need)): the
  contract has no way for a game to take the whole screen, to say that the player leaves, or to switch the sound.
- **Options:** 1. the game, all of it, if its manifest asks for it; the hub shows itself only until the game is ready
  and when it fails; 2. the game, with one small button of the hub in a corner; 3. as now, the hub's bar on top.
- **Proposal** `[A]`: 1. It is what the owner describes, and other games keep the bar without a change. It changes the
  Game Contract (T3, an ADR of its own), and the way out of a game that hangs must be found first. 2 always has that way
  out, but it stays a foreign thing in the picture.
- **Resolution:** the owner accepted the proposals of Q-060 to Q-065, 2026-12-30: "toi review HUD r cac de xuat ok nha"
  (I have looked through the HUD, the proposals are fine). The contract still changes by an ADR of its own.

### Q-061: What is the HUD of Thủ Thành drawn with?

- **Status:** resolved (2026-12-30). Option 1.
- **Raised:** 2026-12-30, by the owner: "lựa chọn render toàn bộ vẽ bằng therejs luôn cho game đồng nhất cũng đc"
  (drawing all of it with Three.js, so that the game is of one piece, is also fine).
- **Tried** ([the note](research/2026-12-30-a-hud-of-its-own.md#4-how-it-is-drawn)): option 1, the whole cycle, in
  Chromium and WebKit.
- **Options:** 1. Three.js draws all of it, over real buttons that one does not see; 2. HTML and CSS, dressed to match;
  3. Three.js alone.
- **Proposal** `[A]`: 1. One light and one stuff for land and HUD, and keys, screen readers and tests go on working. 2
  is cheaper and always sharp, but stays a layer of another world. 3 would make again what a browser gives for nothing.
- **Resolution:** with [Q-060](#q-060-who-holds-the-screen-while-a-game-is-played), by the same words.

### Q-062: What is the HUD of Thủ Thành made of?

- **Status:** resolved (2026-12-30). First option 1, then replaced by
  [Q-069](#q-069-which-look-does-the-hud-take).
- **Raised:** 2026-12-30, by the master, on the trial for the owner.
- **Options:** 1. blue roof slate with a rim of stone, as the towers; 2. wood; 3. stone. All three are in the trial.
- **Proposal** `[A]`: 1. It is the colour of the player's own towers, and amber stands out on it best.
- **Resolution:** with [Q-060](#q-060-who-holds-the-screen-while-a-game-is-played), by the same words.

### Q-063: What does one see on opening Thủ Thành?

- **Status:** resolved (2026-12-30). Option 1.
- **Raised:** 2026-12-30, by the owner: "sau khi vào game từ hub thì toàn bộ flow sẽ do game kiểm soát" (after one
  enters from the hub the whole flow is controlled by the game).
- **Settled before:** the first opening goes straight to level 1, without a title
  ([the game's page](product/games/hex-defense.md#a-game-from-start-to-end)).
- **Options:** 1. the first time straight into level 1, from then on the title with "Chơi tiếp" (go on); 2. always the
  title; 3. always straight into the game that was left.
- **Proposal** `[A]`: 1. It keeps "play first" and still gives the game a face. It costs one touch more than 3 for who
  comes back.
- **Resolution:** with [Q-060](#q-060-who-holds-the-screen-while-a-game-is-played), by the same words.

### Q-064: How does one choose a level?

- **Status:** resolved (2026-12-30). Option 1.
- **Raised:** 2026-12-30, by the master, on the trial for the owner.
- **Options:** 1. islands in one sea, lighter the more lamps they have; the camera dives into the chosen one; 2. a list
  of cards with a picture each.
- **Proposal** `[A]`: 1. The lands exist already as models, so choosing and playing are one world. 2 is quicker to scan
  once there are many more levels than sixteen.
- **Resolution:** with [Q-060](#q-060-who-holds-the-screen-while-a-game-is-played), by the same words.

### Q-065: What does the pause look like?

- **Status:** resolved (2026-12-30). Option 1.
- **Raised:** 2026-12-30, by the master, on the trial for the owner.
- **Options:** 1. a honeycomb with "Tiếp tục" (go on) in the middle; a touch outside clears it, and one can look and
  build while time stands; 2. an ordinary column of buttons.
- **Proposal** `[A]`: 1. A thumb reaches all of it, and it is the game's own shape. 2 has room for more than seven
  things; so far there are six.
- **Resolution:** with [Q-060](#q-060-who-holds-the-screen-while-a-game-is-played), by the same words.

### Q-066: What does the phone's "back" do in a game?

- **Status:** resolved (2026-12-30). Option 1.
- **Raised:** 2026-12-30, by the master, for [ADR-0018](decisions/0018-a-game-may-hold-the-whole-screen.md): once the hub's
  bar is gone, "back" is what a hand finds by itself.
- **Options:** 1. one step at a time: it closes what is open, then shows the pause, and from there leaves; 2. it leaves at
  once, as today; the game is saved.
- **Proposal** `[A]`: 1. One "back" too many costs nothing then, and the pause is where "Rời game" (leave) is anyway. If
  the game does not answer, the hub shows its bar.
- **Resolution:** the owner, 2026-12-30: "ok duyệt hết theo đề xuất, merge #56 rồi #58 đi" (all approved as
  proposed; merge #56, then #58).

### Q-067: How large is the HUD?

- **Status:** resolved (2026-12-30). Option 1.
- **Raised:** 2026-12-30, by the master: on the owner's own phone, set to 640 points across, the trial's buttons were a
  third smaller than on a usual one ([the note](research/2026-12-30-a-hud-before-code.md#4-how-large)).
- **Options:** 1. by the glass, by itself, and a setting "Cỡ nút và chữ" (size of buttons and letters): small, by itself,
  large; the land's cells follow the same measure; 2. always the same number of points, as now.
- **Proposal** `[A]`: 1.
- **Resolution:** with [Q-066](#q-066-what-does-the-phones-back-do-in-a-game), by the same words.

### Q-068: Where does each thing of the HUD stand?

- **Status:** resolved (2026-12-30). Option 1.
- **Raised:** 2026-12-30, by the master, so that bosses, friends and the meter find their place before the first line is
  written ([tried with all of it at once](research/2026-12-30-a-hud-before-code.md#5-room-for-what-comes)).
- **Options:** 1. six fixed places: upper left the keep's lives and gold, the waves and the boss; upper right time; left
  edge friends and the meter; right edge the camera; lower edge what is next; at the chosen cell its buttons; 2. the
  same with left and right changed, for the left hand, as a setting; 3. the player moves everything.
- **Proposal** `[A]`: 1 now. 2 costs little once the places are data, and can follow when somebody asks. 3 is much work,
  and every later packet would have to fit every arrangement.
- **Resolution:** with [Q-066](#q-066-what-does-the-phones-back-do-in-a-game), by the same words.

### Q-069: Which look does the HUD take?

- **Status:** resolved (2026-12-30). Option 4, with option 1 as the default.
- **Raised:** 2026-12-30, by the owner, on the trial made of roof slate: "styles trông cổ quá, tôi cần mềm mại hiện đại
  trông hấp dẫn, ngoài ra khi tôi nhấn có thấy kiểu overlay khi click down -> làm cho tự nhiên hơn đi" (the styles look
  too old, I need it soft, modern and attractive; and when I press I see a kind of overlay on touching down, make that
  more natural).
- **Options:** one soft HUD in three palettes: 1. "Sữa", white; 2. "Kính đêm", dark violet that lets a little through;
  3. "Kẹo", bright violet; 4. all three, chosen by the player.
- **Resolution:** the owner, 2026-12-30: "ok style ổn nha, giữ cả 3 tông có thể cho user setting nha, Sữa làm default,
  chốt HUD nhé" (the style is fine, keep all three palettes, as a setting for the user, Sữa as the default; the HUD is
  settled). What it looks like: [the packet](plans/p3-mvp/packets/td-hud.md#the-look).

### Q-070: Are the damage numbers shown from the start?

- **Status:** resolved (2026-12-31). Option 1.
- **Raised:** 2026-12-31, by the master, on the board of the three islands.
- **Options:** 1. on, as built: one number for each enemy, summed; 2. off, and a line in the settings.
- **Proposal** `[A]`: 1, to be settled after a game. Off is calmer, but many would never know of them.
- **Resolution:** the owner, 2026-12-31, after playing the three islands: "tôi choi thu r, trai nghiem tot, bat tay theo
  huong đó đi" (I have played it, the experience is good, set to work in that direction).

### Q-071: Is the music fetched only by those who turn it on?

- **Status:** resolved (2026-12-31). Option 1.
- **Raised:** 2026-12-31, by the master, on the same board: the music is off by default, yet everybody fetches its 1.07
  MB, for the contract keeps every file of a game for playing offline.
- **Options:** 1. the contract lets a game name files that are fetched when wanted; 2. as it is.
- **Resolution:** with [Q-070](#q-070-are-the-damage-numbers-shown-from-the-start), by the same words. How:
  [ADR-0019](decisions/0019-files-a-game-fetches-when-wanted.md).

### Q-072: What does a raised lamp give?

- **Status:** open.
- **Raised:** 2026-12-31, by the owner after playing: "à cơ chế đền tốt, tôi thấy nâng cấp đèn khá dễ" (the lamps work
  well; I find raising them rather easy). Read by the master as cheap `[A]`.
- **Found:** the price is not what is weak. Two dearer prices changed nothing on level 3, for the bots hardly ever raise
  a lamp: the good one in 3 of 100 games at today's price. Building the wider light at once for 60 gold, its price
  today, wins 72 of 100 games, a small lamp for 30 wins 80: a second small one always does more.
- **Options:** 1. as it is: a raise is for where there is no free cell left beside the road; 2. a raised lamp gives what
  a second one cannot: at level 3 enemies in its light take a tenth more of every hit, by day too, and the raises cost
  50 and 80; 3. the same through reach alone: 2, 3 and 4 cells.
- **Proposal** `[A]`: 2, tried in the lab first, after `td-bosses`. Lamps would then be worth something by day, and
  "raise this one or build another" would be a real choice. 3 is simpler, but lights most of a small land.

### Q-073: Is there a UAT on this machine after all?

- **Status:** resolved (2027-01-01). Option 1.
- **Raised:** 2026-12-31, by the owner: "tôi muốn có 1 bản docker dựng như UAT, và 1 dạng dev có thể phát triển và kiểm
  nhanh" (I want one Docker build set up like UAT, and one dev form for developing and checking fast).
  [Q-003](#q-003-is-there-a-uat-stage) was answered with no UAT on 2026-12-14, when testing on prod was the plan; prod
  is now put off without a date.
- **Found:** both can be made from what is here ([research](research/2026-12-31-two-forms-to-play-on.md)).
- **Options:** 1. `uat`, the release's images from `main` on this machine with data that stays, and `dev`, where a
  change is seen in seconds, with one tool for agents on both; 2. `dev` alone; the lab stays the nearest thing to prod.
- **Proposal** `[A]`: 1. It is no gate before prod and nothing for the infra team; that can be asked again at go-live.
- **Resolution:** the owner, 2027-01-01, asked to build both and to open UAT to the phone by a real domain afterwards:
  "ok tốt, ở phần dev bạn hãy research và brainstorming giải pháp ổn và hiệu quả nhé, đay sẽ là flow mà bạn (Agent) sẽ
  sử dụng đẻ phát triển đó, có thể xong bạn sẽ đây rleen UAT cho tôi chơi, ổn chứ" (good; for the dev part, research and
  think up a solution that is sound and efficient, for it is the flow you, the agent, will develop with; when something
  is done you put it on UAT for me to play). [ADR-0020](decisions/0020-uat-and-dev-on-this-machine.md).

### Q-074: How does the owner's phone reach the local UAT?

- **Status:** resolved (2027-01-01). Option 2, after `uat` stands.
- **Raised:** 2026-12-31, by the master, from the same [research](research/2026-12-31-two-forms-to-play-on.md) (§5).
- **Options:** 1. not at first: a computer only, and the single file for the phone; 2. a name under our domain that leads
  to this machine's private address, with a public certificate; 3. Tailscale's own certificate, with a port for each game
  and a hub built for it; 4. our own certificate installed on the phone.
- **Proposal** `[A]`: 2, after `uat` stands. It needs from the owner a DNS record and a key that may change DNS.
- **Resolution:** with [Q-073](#q-073-is-there-a-uat-on-this-machine-after-all), by the same words. On 2027-01-02 the owner
  went further: `uat` is on the internet, at the main domain ([ADR-0021](decisions/0021-uat-at-the-main-domain.md)).

### Q-075: May the server side stand on Temporal and RabbitMQ?

- **Status:** resolved (2027-01-01). Yes, where a packet needs one.
- **Raised:** 2027-01-01, by the owner: "về hạ tầng, tôi chấp nhận phụ thuộc sử dụng thêm nền tảng dùng chung Temporal,
  rabbitmq luôn nha, nên phân server bạn cần thì cứ dựng nó từ nền tảng rồi tận dụng thiết kế từ đầu nếu cần nhé" (for
  the infrastructure, I accept depending on the shared platforms Temporal and RabbitMQ too; so where you need a server
  part, build it on the platform and use it in the design from the start, if needed).
- **Read as** `[A]`: a permission, not an order to use them. A packet that would otherwise build its own queue, retry or
  timer takes the platform's instead, and says so in its ADR (T3), with what development and `uat` run in its place.
- **Where they would fit** `[A]`: Temporal for work that is long and must not be lost, such as machines that play a level
  somebody sent in before it goes on the shelf (`packs`); RabbitMQ for news that several read, such as telemetry. Not for
  the turns of a room: they are 100 ms apart, and [ADR-0015](decisions/0015-rooms-that-only-order.md) keeps them in the
  API's memory.
- **Today** nothing needs either: everything up to the co-op is in the browser or in PostgreSQL.

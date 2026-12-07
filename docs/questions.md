# Open questions

One entry per question. An agent may add a question and propose options; only the owner resolves one. A resolved
question keeps its entry and links to where the answer now lives (an ADR, a requirement or a plan log).

Format: `### Q-NNN: title`, then **Status** (`open` | `resolved`), **Raised** (date, by whom, source), the question,
options if any, and **Resolution**.

Q-001 to Q-008 come from v1 PRD §22 ([archive](../archive/v1/tohe-PRD.md)), raised by the extraction on 2026-12-07.

### Q-001: Who is the primary player?

- **Status:** open
- The product targets players aged 16+ (v1-ADR-0057), but most v1 games declare ages 3+ and several design rules
  target young children. Who is the primary player of the platform, and of each game?

### Q-002: Are daily streaks allowed?

- **Status:** open
- v1's Ghép Khối daily has a consecutive-day streak; Lấp Ô and Chạm Ghép say a missed day never takes anything away.
  The principle is "no streaks that punish". Which rule is the platform's?

### Q-003: Is there a UAT stage?

- **Status:** open
- The v1 spec says UAT holds real family data and gates every prod release. The owner set UAT aside on 2026-10-24 to
  test on prod while pre-launch, and the spec never recorded it. Does the rebuild keep a UAT stage?

### Q-004: Communities and invite codes

- **Status:** open
- Communities and invite codes exist in v1 (v1-ADR-0028), but joining one from an entry was never built. Keep,
  simplify or drop?

### Q-005: Status page and email subdomain

- **Status:** open
- v1 docs list the steps for `status.` and `notify.` but do not confirm they were live. Are they in the rebuild, and
  when?

### Q-006: What is the MVP?

- **Status:** open
- Which areas form the first release? A possible cut `[A]` from the extraction: (1) shelf and play, device profiles,
  offline saves, public pages, Game Contract; (2) accounts and sync; (3) rooms and boards; (4) Studio and console.

### Q-007: Which games come back?

- **Status:** open
- All seven v1 games, or a subset? Ghép Khối was the reference real game and Chạm Chấm the minimal one.

### Q-008: Where things stood in v1

- **Status:** open
- v1's "Where things stand" table in `surfaces.md` contradicts the rows above it and the surface-v2 log. The
  extraction treats ADRs and plan logs as more recent. Does anything in the rebuild depend on settling this, or can it
  be closed as historical?

### Q-009: Where does prod run?

- **Status:** resolved (2026-12-07). Prod runs on k3s, operated by the infra team. This repo delivers images and a
  Helm chart, and local dev uses Docker Compose. See ADR-0005.
- **Raised:** 2026-12-07, master, while drafting ADR-0002.
- The reference deploy can be Docker Compose with Caddy, or the k3s this machine already runs (v1 used
  Kubernetes/Helm with Caddy). Which host runs prod, and is it shared with other projects? This decides the deploy
  ADR.

### Q-010: Will third parties build games?

- **Status:** open
- **Raised:** 2026-12-07, master, while drafting ADR-0002.
- The v1 PRD names "game creators, human or AI" (§10). If people outside the owner's control can ship a game, its
  pure rules module cannot run in the API process: `node:vm` is not a security boundary `[T]`, so it would need
  process-level isolation. Until this is answered, ADR-0002 allows first-party rules only.

Q-011 to Q-021 were raised on 2026-12-07 by the K7 builder while drafting the
[identity spec](architecture/identity.md), whose §12 lists the default each one keeps until it is answered.

### Q-011: Child profiles and the age gate

- **Status:** open
- **Raised:** 2026-12-07, K7 builder, identity spec §2.1; v1 PRD L130, L319, L350–363. Depends on Q-001.
- v1 had child profiles (an age band, never an account), a 16+ confirmation at sign-up, an age-filtered catalog,
  "play with outsiders" off by default, and under-16 device profiles continuing with a parent's permission. Does the
  rebuild keep child profiles? If so: which age bands, how age is stated or checked at sign-up, and how a parent
  confirms permission for an under-16 device profile?
- Options: (1) no child profiles, 16+ confirmation only; (2) v1's child profiles as they were; (3) a reduced set.

### Q-012: Registration modes and sign-in method switches

- **Status:** open
- **Raised:** 2026-12-07, K7 builder, identity spec §4.3, §4.7; v1 PRD L330–331. Related to Q-004.
- v1 let the operator set registration to open, invite-code only or closed at run time, and switch each sign-in
  method off. Does the rebuild keep these switches? Switching a method off also changes which "ways in" count when a
  user unlinks a provider or removes a password (spec §4.7).

### Q-013: Proof of work before an email code, and the daily ceiling of wrong codes

- **Status:** open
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

- **Status:** open
- **Raised:** 2026-12-07, K7 builder, identity spec §9 (ASVS 5.0 V6.3.3, V7.1.1).
- ASVS 5.0 level 2 asks for multi-factor authentication or a documented rationale. Player accounts sign in with one
  factor (email code, password or OAuth), and NIST SP 800-63B-4 says email "SHALL NOT be used for out-of-band
  authentication". Which target applies to players?
- Options: (1) accept single factor for players with the rationale in the spec (low-value data, step-up for every
  account change); (2) offer optional TOTP or passkeys to players; (3) target ASVS level 1 for players and level 2 for
  the console and Studio.

### Q-015: Breached-password check

- **Status:** open
- **Raised:** 2026-12-07, K7 builder, identity spec §4.4 (ASVS 5.0 V6.2.12).
- ASVS level 2 asks that new passwords be checked against breached passwords. Options: (1) a call to the Have I Been
  Pwned range API (sends the first 5 hex characters of a SHA-1; an outside service on the sign-up path); (2) a larger
  list bundled with the API; (3) none, recorded as a gap.

### Q-016: Staff and Studio identities, TOTP enrolment and recovery, and the setup token

- **Status:** open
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

- **Status:** open
- **Raised:** 2026-12-07, K7 builder, identity spec §4.8; v1 PRD L128, L352–353, L386–387.
- v1 names a 6-digit manage PIN (step-up level 1, guarding profile management and the switch from a child's profile
  to an adult's) and an optional 4-digit profile PIN, which is only "rate-limited". What does the profile PIN guard,
  and is it still needed?
- v1 does not say what step-up level 1 means for an account with no manage PIN set. The default asks for the proof of
  level 2 (password or email code). Should setting a manage PIN be required instead, or should level 1 be skipped?

### Q-018: Move or merge a device profile

- **Status:** open
- **Raised:** 2026-12-07, K7 builder, identity spec §3.4, §4.5; v1 PRD L340.
- v1 says "a merged id stays reachable as an alias", but not when a device profile is merged into an existing profile
  instead of moved in with its own id. Is merge offered (always, or only when the account already has 5 profiles)?
  How do saves and scores of the two profiles combine? The second part belongs to the `saves` and `runs` specs.

### Q-019: Can a first OAuth sign-in create an account?

- **Status:** open
- **Raised:** 2026-12-07, K7 builder, identity spec §4.6; v1 PRD L323–327.
- v1 lists Google, GitHub and generic OIDC as ways to sign in, linked by subject, never by email. It does not say what
  happens when an unknown subject signs in.
- Options: (1) no: show "not linked" and offer email-code sign-in, then link in settings; (2) yes, but only after an
  email code to an address the user types, so the provider's email is never trusted; (3) yes, trusting the provider's
  verified email (rejected by the spec's threat model, TH-02).

### Q-020: The 7 days before an account is deleted

- **Status:** open
- **Raised:** 2026-12-07, K7 builder, identity spec §4.12; v1 PRD L342–344.
- v1 deletes an account 7 days after the request, then waits for an admin. During those 7 days: can the user sign in
  and cancel? Do sessions end at the request? Do the account's profiles stay on boards and at tables?
- The default until answered: sessions end at the request, there is no cancel, and the account behaves like a
  suspended one (no way in; sign-in attempts answered as for an unknown address).

### Q-021: Per-IP limit on device creation under carrier-grade NAT

- **Status:** open
- **Raised:** 2026-12-07, K7 builder in review round 2, identity spec §6 (device creation, built in M0).
- Creating a device profile needs no account, so device rows are limited per IP to stop floods. Carrier-grade NAT is
  common on mobile networks in Vietnam `[A]`, so many real players can share one IPv4 address, and a school or café
  can too. The default is 30 new devices per hour per IPv4 address or IPv6 /64. When the limit is hit, the Play app
  keeps playing locally and retries later, so a player loses nothing but the server copy for a while. Which number?
- Options: (1) keep 30/h; (2) a higher number for IPv4 only; (3) no per-IP limit, relying on the 90-day clean-up and
  a global ceiling.

### Q-022: Which PostgreSQL major does prod run?

- **Status:** open
- **Raised:** 2026-12-07, master, packet K2 (local dev stack).
- Prod's PostgreSQL belongs to the infra team (ADR-0005), so the major version is theirs. Dev (Compose) and tests
  (Testcontainers) should run the same major, so features and migrations behave the same.
- Options: (1) the infra team's current major; (2) the newest stable major, pinned in `deploy/compose/compose.yaml`.
- The default until answered: (2), and Testcontainers uses the same image tag.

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

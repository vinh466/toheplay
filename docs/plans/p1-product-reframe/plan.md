# P1 — Product reframe

## Goal

Turn the rough v1 PRD into the rebuild's product spec: what Tò He is, for whom, and which requirements come first.
The owner decides every keep, cut and upgrade; agents prepare options.

## Outputs

- `docs/product/vision.md` (through an ADR, since it is the vision).
- `docs/product/glossary.md`.
- `docs/product/requirements/<area>.md` with `REQ-<AREA>-NNN` IDs and tiers.
- Every v1 open question resolved or deliberately left open in [questions.md](../../questions.md).

## Triage of the v1 PRD

One row per section of [the v1 PRD](../../../archive/v1/tohe-PRD.md). Verdicts: `keep`, `cut`, `upgrade`, `later`,
`undecided`. A verdict needs the owner's word; agents may fill the "Proposal" column.

Proposals were drafted by a `builder` on 2026-12-07. Each reads: proposal · tier if kept · reason (source). Section
numbers (§N) refer to the v1 PRD. A proposal is not a verdict.

| v1 § | Section | Proposal | Verdict | Notes |
| --- | --- | --- | --- | --- |
| 1 | Vision | **upgrade** · n/a (goes to `vision.md` through an ADR) · Keep the calm, no-ads, phone-first vision and the player's loop; drop in-app browsers as a must; rewrite the go/no-go test for 16+ (§1, §3). [Detail](#1-vision) | **upgrade** (owner, 2026-12-07) | Owner 2026-12-07: in-app browser testing (Zalo, Messenger, Facebook) "ko cần làm". v1 vision §1 item 2 names in-app browsers as a must; confirm whether that leaves the vision `[A]` |
| 2 | Principles and non-goals | **keep** · n/a (`vision.md`) · All six principles and every non-goal still hold, and ADR-0002 already encodes several (one instance, games as guests, turn-based rooms); settle streaks through Q-002. | **keep** (owner, 2026-12-07) | Q-002 |
| 3 | Audience and actors | **upgrade** · MVP (16+ player, device profile) · 16+ first, family as a later layer (§3, §21.1–2); tier the actors by area; drop communities (Q-004) `[A]`. [Detail](#3-audience-and-actors) | **upgrade** (owner, 2026-12-07) | Q-001, Q-004 |
| 4 | Surfaces | **keep** · MVP (players' host, `games.`); later hosts with their areas · One host per trust boundary is already ADR-0002; `console.`, `studio.`, `notify.` and `status.` arrive with the area that needs them. | undecided | |
| 5 | Player experience | **keep** · MVP, with sign-up nudges, shared device and English as NEXT · The door, shelf, store pages, offline, install and updates are what M0's shape carries (ADR-0002, M0 plan). Gap: offline game files. [Detail](#5-player-experience) | undecided |§5.5 decided (owner, 2026-12-07): a game opened once plays offline at MVP; how is a K5/K9 question |
| 6 | Accounts, profiles and family | **keep** · NEXT (email-code accounts); LATER (OAuth, family, switches) · The accepted identity spec holds it with §12 defaults; device profiles are MVP through M0 K8 (ADR-0004 "smallest first"). [Detail](#6-accounts-profiles-and-family) | undecided | |
| 7 | Entries and links | **upgrade** · MVP (game and page links, previews); NEXT (share links) · A link is step 4 of the player's loop (§1); counts and expiry can follow accounts `[A]`; community entries go with Q-004. [Detail](#7-entries-and-links) | undecided | |
| 8 | Online rooms | **keep** · NEXT (core tables); LATER (invitations by ID, spectators, history) · `rooms`, `ws` and pure server-side rules are already in the shape (ADR-0002, ADR-0006); Tiến Lên needs it. Core first `[A]`. [Detail](#8-online-rooms) | undecided | |
| 9 | Leaderboards and integrity | **keep** · NEXT (own and global boards, ranked replay); LATER (named boards, PB-06) · Public boards need accounts (§6.6: device profiles never reach them) and a review path (§13). [Detail](#9-leaderboards-and-integrity) | undecided | |
| 10 | Game platform | **keep** · MVP · The Game Contract, sandbox, conformance and versioning are what M0 builds (K4, K10); first-party games only until Q-010 (ADR-0002). [Detail](#10-game-platform) | undecided | |
| 11 | Asset Studio | **later** · LATER · Its own app and host, "later" in ADR-0002, needing staff roles and TOTP first; keep the licence and provenance rules for MVP games `[A]`. [Detail](#11-asset-studio) | undecided | |
| 12 | Agents as users | **later** · LATER · Its only scope is `studio.draft` (§12), so it comes with the Studio; keep "what no agent ever gets" as a rule. | undecided | |
| 13 | Operator console | **keep** · NEXT (minimal: users, moderation, held results, audit); LATER (the rest) · Prod is the infra team's and never patched by hand (ADR-0005, §16), so moderation needs a console. [Detail](#13-operator-console) | undecided | |
| 14 | Telemetry, metrics and health | **keep** · MVP (errors and frame times, first party, visible); LATER (health report) · Weak-phone lag and the cold-start hang were found in the field (§21.8, §21.11) `[A]`. [Detail](#14-telemetry-metrics-and-health) | undecided | |
| 15 | Email and status | **later** · NEXT (outbox, with accounts); LATER (status page) · Email exists only for email-code accounts (§6.1); DNS for `notify.` is the infra team's (ADR-0005). | undecided | Q-005 |
| 16 | Operations requirements | **upgrade** · MVP · Images, chart and automatic migrations are ADR-0005; UAT is Q-003; "self-hostable by others" has no rebuild source, so it is a gap. [Detail](#16-operations-requirements) | undecided | Q-003 |
| 17 | Agent-first development model | **keep** · n/a (process) · Kept by the owner; already adapted in `docs/guides/working-with-agents.md` and used by every M0 packet. | undecided | Kept by the owner (v1 PRD §17); adapt in guides |
| 18 | The games | **upgrade** · MVP (Ghép Khối, Chạm Ghép, Lấp Ô, `hello`); NEXT (Tiến Lên); LATER (others) · Solo DOM games need no accounts or rooms (§19, §21.7) `[A]`. [Detail](#18-the-games) | **upgrade** (owner, 2026-12-07) | Q-007 |
| 19 | Game design principles | **keep** · MVP · They match ADR-0002 rule 4 (pure, seeded rules); two lines conflict with "calm": the streak (Q-002) and "dính hơn" juice. [Detail](#19-game-design-principles) | undecided | |
| 20 | Backlog | **later** · LATER (each idea as an `IDEA`-tier requirement) · Ideas, not requirements; PB-16 moves to §5, PB-14 is settled by ADR-0002's games host, PB-12 is moot `[A]`. | undecided | |
| 21 | Lessons learned | **keep** · n/a (a source) · Cited, never copied: `docs/lessons.md` links it, and these proposals cite the lesson they rest on (ADR-0001). | undecided | |
| 22 | Open questions | moved to `questions.md` | keep | Q-001–Q-008 |

## Proposals in detail

Only rows where the table cannot hold the reasoning. Tiers here are proposals too.

### §1 Vision

- Keep: the quote, the name, the player's loop (open a link, play at once, keep progress, bring someone in), and
  "must be good at" items 1, 3, 4 and 5 (§1).
- Item 2, rewritten `[A]`: "reach someone with a link on Android and iPhone browsers". In-app browsers become best
  effort: not tested, not promised. The owner's "ko cần làm" (P2 log, 2026-12-07) was said about spike S1; whether it
  also drops the promise is the owner's call.
- "One family's corner" stays as history, not as the audience (Q-001).
- Go/no-go test `[A]`: "a player plays a real game on the reference weak phone (§21.11), and it still works with the
  API off", instead of "a child plays". The other two tests stay.

### §3 Audience and actors

- MVP: device profile, and the game creator as first-party humans and agents (Q-010). Identity level `any` only `[A]`.
- NEXT: account, profile and public ID, needed once others see a player (rooms, boards); identity levels `named` and
  `account` with them.
- LATER: child (Q-011), platform staff (Q-016), Studio member, agent.
- Cut, proposed: community (Q-004). Seat, host, spectator and invitee come with §8.

### §5 Player experience

- **5.1:** the door and *Chơi ngay* MVP. *Giữ điểm này?* and the banner NEXT, with accounts. The shared-device prompt
  LATER (several profiles, PIN: Q-011, Q-017).
- **5.2:** the shelf MVP; sections for tables and invitations come with §8. Collections LATER (v1: at about 8 games).
- **5.3:** MVP: `/`, `/games/<id>/`, `/about`, `/promise`, `/terms`, `/privacy`, build-time page checks, `llms.txt`,
  link previews. Privacy and terms are needed even without accounts, since device saves reach the server `[A]`.
  `/family` waits for Q-001; `/en/` is NEXT.
- **5.4:** MVP as written. The *Chơi cùng* tab arrives with §8 `[A]`.
- **5.5:** install offer, updates and cold start MVP. The in-app "open in browser" strip LATER (owner, "ko cần làm").
  **Gap:** the v1 offline strip promises "Trò đã mở trước đó vẫn chơi được", while PB-16 says no page may claim offline
  play until the games origin has a service worker. Proposal `[A]`: a game opened once plays offline at MVP, as the
  vision says; how (`games.` service worker or hub caching) is a K5/K9 design question.
- **5.6:** saves on one device MVP (M0); across devices NEXT, with accounts.
- **5.7:** Vietnamese MVP; English NEXT `[A]`. i18n is not in the stack baseline (ADR-0006); strings go through
  `packages/i18n` from the first UI packet so English stays cheap.
- **5.8:** tokens, light and dark, contrast checks MVP (§21.9); the v1-ADR-0057 look and the 16+ voice as the start. The
  family register waits for Q-001.

### §6 Accounts, profiles and family

- The model lives in `docs/architecture/identity.md` (accepted); this row only tiers it.
- MVP: device profiles (M0 K8).
- NEXT, in ADR-0004's order: email-code accounts with profiles, name filter, sessions, step-up level 2, deletion,
  limits and the privacy goals (§6.6); moving a device profile into an account (Q-018); then password, then OAuth.
- LATER: family and child safety (Q-001, Q-011), registration modes (Q-012), proof of work (Q-013), manage PIN
  (Q-017), Zalo sign-in (PB-15).

### §7 Entries and links

- MVP: game links (`/play/<id>`) and page links, with previews; no sign-in wall (§2). "Links never carry a free path"
  (no open redirect) holds from the first link.
- NEXT: share links `/s/` with counts, expiry and use caps; the "Nhập mã" box; the *Rủ bạn* sheet with a QR code.
  Deep links into a game (v1-ADR-0045, ≤ 2 KB) as an additive contract change.
- With §8: table codes `/r/` and profile IDs. Cut with Q-004: community invites.

### §8 Online rooms

- NEXT, the core: quick play, the open-table list, private tables by code or link, host controls, bots (easy, normal,
  hard), turn timer, reconnect with bot takeover, 8 preset reactions, room lifetime. Who may sit (`named` by default)
  stays, since it removed the sign-up wall (§21.4).
- LATER: invitations by public ID, spectators, history and replays, PB-01 to PB-05, PB-09.
- "Chơi với máy" runs in the browser on pure rules, so a game can ship it before rooms exist `[A]`.
- Constraints: one API instance, rules in worker threads, first-party rules only (ADR-0002, ADR-0006, Q-010).

### §9 Leaderboards and integrity

- MVP: personal bests on the device, inside each game `[A]`. No public board.
- NEXT: the account's own board and the whole server's, by week and all time, top 50 plus the viewer ± 2; ranked runs
  replayed on the server (ADR-0002 rule 4); trust levels and both hold rules. Held results stay hidden until the
  console (§13) can review them.
- LATER: named boards (v1-ADR-0058), the daily challenge (PB-06). Community boards go with Q-004.
- The integrity principles stay as written (automation only hides; people suspend).

### §10 Game platform

- MVP: protocol 1 from K4 (handshake, save, pause) and minimal conformance (K10). Theme, `muted`, locale and scores
  are added as optional fields when the MVP games need them, without a new protocol number (§10.5).
- MVP: the must and must-not lists, the guardrails no declaration lifts, and "a game declares what it depends on".
- NEXT: the `rooms`, `ranked` and entry capabilities, each with its conformance checks.
- The kit's two stages and one Menu button (§21.5) as a library games may use `[A]`; effects later.
- The new-game flow (§10.7) belongs in `docs/guides/`, with `docs/templates/game.md`.

### §11 Asset Studio

- The Studio app, its CLI, MCP and AI generation: LATER (`studio.` is "later" in ADR-0002).
- From MVP, every asset in a game still records its licence and provenance in the game's folder, with v1's allowed
  licences and generated credits `[A]`. One manifest and one check now avoid a licence audit later.
- Vườn Rau, the Studio pilot, moves with it (§18).

### §13 Operator console

- None at MVP: with device profiles only, no name, board or table is public, so nothing needs moderating `[A]`.
- NEXT, before public boards or rooms with strangers: staff sign-in with TOTP (ADR-0004 order); users (find, suspend,
  sign out everywhere, delete); moderation (rename, hide from boards, take off tables, revoke links); held-result
  review; the audit log.
- LATER: overview counts, device health, Studio members, agents, sign-in switches (Q-012, Q-013).

### §14 Telemetry, metrics and health

- MVP `[A]`: errors, frame times and renderer fallbacks per game; first party; the player can see the last batch; a
  device switch; the device id renewed every 30 days; raw data kept 30 days.
- NEXT: the account switch, counters a game defines. LATER: the health report, the newcomer funnel, CSP and crash
  reports (PB-18), the Grafana export.
- Server metrics and alerting are the infra team's (ADR-0005). Observability beyond logs is not in the stack baseline
  (ADR-0006), so the first telemetry packet picks its libraries.

### §16 Operations requirements

- Keep: one build promoted by tag; images and the chart (ADR-0005); migrations run automatically, never by hand
  (ADR-0003); games keep working with the API down.
- Environments: dev, CI and prod (ADR-0005). UAT is Q-003.
- "Self-hostable by others" `[A]`: no rebuild source asks for it, and ADR-0005 serves the infra team. Proposed: not a
  goal now; the chart's operator docs keep it possible.
- Gap: v1's release words ("merge", "deploy", "lên prod") assumed the owner deploys. With prod run by the infra team,
  who says "lên prod" is open; the first release packet settles it (ADR-0005, "not decided here").

### §18 The games

| Game | Proposal | Tier | Why |
| --- | --- | --- | --- |
| Chạm Chấm (`hello`) | keep | MVP | The technical reference, built in K4; whether it sits on the shelf is the owner's call |
| Ghép Khối | keep | MVP | The reference real game (§18); "Ca hôm nay" follows Q-002; Cổ điển becomes ranked with boards (NEXT) |
| Chạm Ghép | keep | MVP | Solo, no timer, released to v1 prod ("xong release prod"); Vô Tận ranked with boards |
| Lấp Ô | keep | MVP | Solo and calm; its daily already never removes a stamp |
| Tiến Lên | keep | NEXT | Online needs §8; the bots mode could ship earlier `[A]` |
| Vân Du Ký | later | LATER | The largest game: 48 stages, a tower, events, a world boss (§18) |
| Vườn Rau | later | LATER | The Studio pilot at 0.1.0; goes with §11 and the full farm (§20.1) |

Not verified: the cost of porting each v1 game to the new contract. No v1 game code was read.

### §19 Game design principles

- Keep: no pressure, reasons to return, the core untouched, the recurring shape (itself `[A]` in v1), phone first,
  tap-to-place, light and dark, reduced motion, colour-blind palettes, two stages, the build rules, iterate by playing.
- Conflict: "no streaks that punish" (§2) against Ghép Khối's streak. See Q-002.
- Conflict: "Juice in tiers, 'tối ưu để người chơi dính hơn'" against "Calm" and "no dark patterns" (§2, §19).
  Proposal `[A]`: keep juice as feedback; drop "players stay hooked" as a goal. The owner decides.
- The rules "for young children" depend on Q-001. Their kindness (no failure states, helpful draws, hints) suits any
  player, so each game may keep it `[A]`.

## Order [A]

Proposed: vision and audience first (§1–3), because every later verdict depends on who the player is; then the MVP
cut (Q-006); then area by area.

### First decisions for the owner

Proposed by the `builder` on 2026-12-07; each line is a recommendation, not a decision.

1. **Q-001, the primary player.** Recommend 16+ players first, family as a later layer (v1 PRD §3, §21.1–2); every
   game still declares its own age.
2. **§1–§3, the vision, principles and non-goals.** Recommend v1's, with three edits: in-app browsers best effort,
   not a must; a go/no-go test about a player, not a child; streaks as in Q-002 option 2.
3. **Q-006, the MVP.** Recommend cut 1: shelf and play, device profiles, offline saves, public pages, the Game
   Contract, error telemetry. Accounts and sync are the first NEXT milestone.
4. **Q-007, the games.** Recommend Ghép Khối, Chạm Ghép and Lấp Ô, plus `hello` as the technical reference; Tiến
   Lên next, with rooms.
5. **§5.5, offline play of a game opened once.** Recommend MVP, as the vision says ("offline after the first visit");
   how it is built goes to K5 and K9 before K5 starts.

## Log

See [log.md](log.md).

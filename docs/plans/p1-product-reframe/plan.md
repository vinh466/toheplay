# P1 — Product reframe

## Goal

Turn the rough v1 PRD into the rebuild's product spec: what Tò He is, for whom, and which requirements come first.

## Outputs

- [`docs/product/vision.md`](../../product/vision.md), through ADR-0007, amended by ADR-0009.
- [`docs/product/glossary.md`](../../product/glossary.md).
- `docs/product/requirements/<area>.md` for the MVP areas: [PLAY](../../product/requirements/play.md),
  [GAMES](../../product/requirements/games.md), [IDENTITY](../../product/requirements/identity.md),
  [OPS](../../product/requirements/ops.md).
- Every v1 open question resolved or deliberately left open in [questions.md](../../questions.md).

## Tiers

- **MVP:** what the first invite needs, plus what the owner already put in the MVP. The first invite waits for two
  real games, Ghép Khối and Chạm Ghép (owner, 2026-12-14, [log](log.md)). It needs: those two games, the hub, saves,
  invite and link codes, offline, install, the contract additions those two games need, and the privacy notice
  (ADR-0009 §1). Two MVP items are not needed for the first invite: Lấp Ô (Q-007) and error telemetry (Q-006).
- **NEXT:** passkeys, rooms with Tiến Lên, boards and ranked runs, English.
- **LATER:** the rest. **Cut:** what ADR-0009 removed (public pages, SEO, link previews, email, passwords, OAuth,
  communities, the family layer and child profiles, PINs).

## Triage of the v1 PRD

One row per section of [the v1 PRD](../../../archive/v1/tohe-PRD.md) (§5 by subsection). `[A]` rows are the
master's, 2026-12-14, under the owner's word of that day ([log](log.md)) and the standing rule in
[working with agents](../../guides/working-with-agents.md#day-to-day-calls).

| v1 § | Section | Verdict | Decided by | Tiers and notes |
| --- | --- | --- | --- | --- |
| 1 | Vision | **upgrade** | owner, 2026-12-07; ADR-0007, ADR-0009 | Lives in [vision.md](../../product/vision.md) |
| 2 | Principles and non-goals | **keep** | owner, 2026-12-07; ADR-0007 | vision.md; principle 1 amended by ADR-0009 |
| 3 | Audience and actors | **upgrade** | owner, 2026-12-07 (Q-001); ADR-0009 | 16+ friends the owner invites. Communities (Q-004) and child actors (Q-011) cut by ADR-0009. Actors: [identity §2.1](../../architecture/identity.md#21-actors-and-objects) |
| 4 | Surfaces | **upgrade** `[A]` | master, 2026-12-14 | MVP: the closed players' host (ADR-0009) and one origin per game (ADR-0008). LATER: `console.`, `studio.` with their areas. `notify.` cut (no email, ADR-0009); `status.` is Q-005 |
| 5.1 | First visit and the door | **upgrade** | owner, 2026-12-13 (ADR-0009) | The door becomes the entry flow (invite or link code, username), MVP. "Sign up after value" becomes "suggest a passkey" (vision principle 1), NEXT. Shared-device prompt cut (one profile per device) |
| 5.2 | The shelf | **keep** `[A]` | master, 2026-12-14 | MVP: every game as a card with Play. *Chơi tiếp* and *Gần đây* NEXT; tables and invitations with rooms (NEXT); search, tags, collections LATER (v1: at about 8 games) |
| 5.3 | Public pages, SEO, GEO | **cut** | owner, 2026-12-13 (ADR-0009 §1) | No public pages, SEO, JSON-LD, `llms.txt` or link previews. The closed entry page is K6b. The privacy notice stays, last before the first invite |
| 5.4 | Launch and play | **keep** `[A]` | master, 2026-12-14 | MVP: full screen, one way back, each game declares its orientation. The three-tab bar comes with a second tab's content (rooms, NEXT) |
| 5.5 | Offline, install, updates | **keep** | owner, 2026-12-07 (offline); master `[A]` (rest) | MVP: a game opened once plays offline (built in K5c), install with the iPhone how-to, no update mid-game, no wait on the network at start (v1 §21.8). Old hub builds are not supported (owner, 2026-12-14). In-app browser strip cut (vision item 2) |
| 5.6 | Saves and sync | **keep** `[A]` | master, 2026-12-14 | MVP: saves on the device first, synced to the profile on every device (K5b, [save sync](../../architecture/contracts/save-sync.md)). Q-006 put sync with accounts in NEXT; ADR-0009 moved the way onto another device (link codes) into M0 |
| 5.7 | Languages | **upgrade** `[A]` | master, 2026-12-14 | Vietnamese MVP; English NEXT (vision: "the support"). Public-page language rules cut with §5.3 |
| 5.8 | Look, theme, voice | **keep** `[A]` | master, 2026-12-14 | MVP: light and dark following the device, WCAG AA contrast (v1 §21.9), the 16+ voice. v1-ADR-0057's look is the start. Family register cut (ADR-0009) |
| 6 | Accounts, profiles, family | **upgrade** | owner, 2026-12-13 (ADR-0009) | MVP: one profile and username, invite and link codes, no IP stored. NEXT: passkeys. Cut: email, passwords, OAuth, several profiles, family and child safety, PINs, step-up. Spec: [identity](../../architecture/identity.md) |
| 7 | Entries and links | **upgrade** `[A]` | master, 2026-12-14 | MVP: game links `/play/<id>` with no free path (no open redirect); invite and link codes in the fragment (ADR-0009). NEXT: share links from a game (both MVP games used them). LATER: the *Nhập mã* box, *Rủ bạn* with a QR code, counts and caps. Cut: previews (ADR-0009 §1), community invites (Q-004) |
| 8 | Online rooms | **keep** | owner, 2026-12-07 (Q-007: Tiến Lên next, with rooms) | NEXT: the core (quick play, tables by code or link, host controls, bots, turn timer, reconnect, 8 reactions, room lifetime). LATER: invitations by username, spectators, history, PB-01–05, PB-09. Identity levels are moot: every player has a username `[A]` |
| 9 | Leaderboards and integrity | **keep** `[A]` | master, 2026-12-14 | MVP: personal bests on the device, inside each game. NEXT: boards of all players by week and all time, ranked runs replayed on the server, the hold rules and integrity principles. LATER: named boards, PB-06. Community boards cut (Q-004) |
| 10 | Game platform | **keep** `[A]` | master, 2026-12-14 | MVP: protocol 1 ([Game Contract](../../architecture/contracts/game-contract.md)), one origin per game, conformance, versioning, first-party only (Q-010), and the additions the two MVP games need ([GAMES](../../product/requirements/games.md)). NEXT: the new-game guide (vision's go/no-go test). The kit's shell: what the two games use, MVP |
| 11 | Asset Studio | **later** `[A]` | master, 2026-12-14 | LATER, with its own host and staff sign-in (Q-016). From MVP a game names the licence of each third-party asset, with v1's allowed licences |
| 12 | Agents as users | **later** `[A]` | master, 2026-12-14 | Its only scope is `studio.draft`, so it comes with the Studio |
| 13 | Operator console | **later** `[A]` | master, 2026-12-14 | The owner's commands replace it ([identity §4.6](../../architecture/identity.md#46-owner-commands-k8b)). Reopen with boards or rooms if moderation needs more than commands |
| 14 | Telemetry, metrics, health | **keep** | owner, 2026-12-07 (Q-006: error telemetry in the MVP); master `[A]` (tiers) | MVP, not needed for the first invite: errors and frame times per game, first party, visible to the player, in the privacy notice. LATER: counters a game defines, the health report, PB-18. Server metrics are the infra team's (ADR-0005) |
| 15 | Email and status | **cut** (email); status page open | owner, 2026-12-13 (ADR-0009: no email) | Status page: Q-005, left open |
| 16 | Operations | **upgrade** `[A]` | master, 2026-12-14; owner, 2026-12-14 (no UAT) | MVP: images and chart, one build promoted by tag, migrations run automatically (ADR-0003, ADR-0005), games keep working with the API down. UAT cut (owner, 2026-12-14). "Self-hostable by others" cut: a private app `[A]` |
| 17 | Agent-first development | **keep** | owner (v1 PRD §17) | Adapted in [working with agents](../../guides/working-with-agents.md) |
| 18 | The games | **upgrade** | owner, 2026-12-07 (Q-007); owner, 2026-12-14 (first invite) | See [The games](#the-games) |
| 19 | Game design principles | **keep** `[A]` | master, 2026-12-14 | Kept, with two changes: "tối ưu để người chơi dính hơn" is dropped as a goal (vision principle 3, "Calm"); juice stays as feedback. Streaks follow Q-002. The kindness rules for children (no failure states, helpful draws, hints) stay for every player |
| 20 | Backlog | **later** `[A]` | master, 2026-12-14 | Ideas stay in the v1 PRD until picked. Done: PB-14 (ADR-0008), PB-16 (K5c). Cut: PB-11 (no child profiles) and PB-15 (no OAuth), by ADR-0009; PB-12 moot (no v1 console). PB-08 needs a vision change |
| 21 | Lessons learned | **keep** `[A]` | master, 2026-12-14 | A source, cited, never copied |
| 22 | Open questions | **keep** | P0 (2026-12-07) | Moved to `questions.md` as Q-001–Q-008 |

### The games

| Game | Verdict | Tier | Notes |
| --- | --- | --- | --- |
| Ghép Khối (`merge-block`) | keep | MVP, first invite | *Ca hôm nay* counts days (Q-002). Cổ điển ranked and the challenge link: NEXT |
| Chạm Ghép (`tap-merge`) | keep | MVP, first invite | Vô Tận ranked: NEXT |
| Lấp Ô (`fill-blocks`) | keep | MVP, not needed for the first invite | Its streak board becomes a count (Q-002); boards NEXT |
| Chạm Chấm (`hello`) | keep | MVP | The technical reference (K4, K10) |
| Tiến Lên (`tien-len`) | keep | NEXT | With rooms |
| Vân Du Ký, Vườn Rau | later | LATER | The largest game; the Studio pilot |

All decided by the owner (Q-007, 2026-12-07; the first invite, 2026-12-14).

**Q-007's premise was wrong (fact).** Q-007 called these "the solo DOM games". A scout read the v1 repository
`vinh466/toheplay_v1` on 2026-12-14 (`games/merge-block`, Ghép Khối 3.0.0; `games/tap-merge`, Chạm Ghép 0.9.1): both
are TypeScript on Phaser 4 (the board on a canvas, menus in DOM), each with about 1.4 MB of JavaScript for Phaser.
They use v1 SDK features protocol 1 lacks (theme, settings change events, scores and runs, ranked replay, share
links, telemetry) and v1's kit (HUD, synthesized sound, haptics). Q-007's resolution stands; the port cost and the
weight on the reference weak phone are not measured yet.

## Log

See [log.md](log.md).

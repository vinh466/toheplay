# Tò He — Product Requirements Document

This document captures the **product** of Tò He (what it is, for whom, and why) so that it can be rebuilt from
scratch in a new repository, on any stack. It deliberately leaves out how the current version is built.

- **Date:** 2026-12-07
- **Extracted from:** `vinh466/tohe-play`, `main` at `4b5700c`. It draws on `docs/` (the spec), the 59 ADRs in
  `docs/decisions/`, the plan spaces in `plans/`, and each game's `SPEC.md`.
- **Status:** draft. The owner has not reviewed it yet.

## How to read this

- **Status tags.** Each requirement is tagged with its status today:
  - **[LIVE]**: built and running.
  - **[PLANNED]**: decided, but not built yet.
  - **[IDEA]**: only in a backlog.

  In a rebuild, [LIVE] is the baseline to reach, and the rest is optional.
- **Sources.** The *Source* paths and ADR numbers point into the old repository, so a builder can read the full
  reasoning. Numbers such as limits and lifetimes are copied from those sources.
- **Owner quotes** are in Vietnamese, word for word, with an English gloss where it helps.
- **Facts vs. assumptions.** Anything inferred is marked **[A]**. Contradictions and decisions that are still open are
  collected in [§22 Open questions](#22-open-questions-for-the-rebuild). Do not resolve them silently.
- **Out of scope:** technology choices. The old stack was a React PWA, a .NET API, PostgreSQL, Phaser,
  Kubernetes/Helm and Caddy. It is mentioned only where it explains a lesson.

## Contents

1. [Vision](#1-vision)
2. [Principles and non-goals](#2-principles-and-non-goals)
3. [Audience and actors](#3-audience-and-actors)
4. [Surfaces](#4-surfaces)
5. [Player experience](#5-player-experience)
6. [Accounts, profiles and family](#6-accounts-profiles-and-family)
7. [Entries and links](#7-entries-and-links)
8. [Playing together: online rooms](#8-playing-together-online-rooms)
9. [Leaderboards and integrity](#9-leaderboards-and-integrity)
10. [The game platform (for game creators)](#10-the-game-platform-for-game-creators)
11. [Asset Studio](#11-asset-studio)
12. [Agents as users](#12-agents-as-users)
13. [Operator console](#13-operator-console)
14. [Telemetry, metrics and health](#14-telemetry-metrics-and-health)
15. [Email and status](#15-email-and-status)
16. [Operations requirements](#16-operations-requirements)
17. [Agent-first development model](#17-agent-first-development-model)
18. [The games](#18-the-games)
19. [Game design principles](#19-game-design-principles)
20. [Backlog](#20-backlog)
21. [Lessons learned](#21-lessons-learned)
22. [Open questions for the rebuild](#22-open-questions-for-the-rebuild)

---

## 1. Vision

> "Casual mini-game portals are full of ads and interruptions. Tò He is a calm alternative: a handful of small
> games, no ads, no tracking, playable in a phone browser in seconds." (`docs/vision.md:8-10`)

- **The name.** *Tò he* are Vietnamese figurines made of coloured rice dough: small, bright and shaped quickly. Each
  game is one such figurine (`docs/vision.md:12-13`).
- **Origin.** It started as one family's corner and is now open to anyone the owner shares it with. It is also the
  owner's learning project for building a durable technical foundation (`docs/vision.md`).
- **The player's loop:**
  1. open a link or find a page;
  2. play at once, with no account;
  3. keep progress in an account;
  4. bring someone in with a link.

  (`docs/vision.md:21-27`)
- **What it must be good at** (`docs/vision.md:38-47`):
  1. Instant play on a phone. Installable as a PWA, and offline after the first visit.
  2. Reaching someone with a link: on Android, on iPhone, and inside a chat app's browser (Zalo, Messenger,
     Facebook).
  3. Many small games in one place, sharing one catalog, profiles, saves and scores. Public boards hold only results
     the platform trusts.
  4. Fast game creation with AI help. AI agents are the main builders of games and assets.
  5. Technology freedom for each game, behind one stable contract.
- **Original go/no-go test** (`docs/vision.md:59-67`):
  - a child plays a real game on a real phone, with synced saves, and it still works with the API off;
  - an AI agent builds a second game from the docs alone;
  - maintaining it "still feels like fun, not a chore".

## 2. Principles and non-goals

### Principles

- **Play first.** No sign-in before playing. A link always plays at once and never hits a sign-in wall. Sign-up is
  suggested only after the player has had something worth keeping (ADR 0005, 0043, 0057).
- **Offline first.** Saves and scores are written on the device first and nothing waits for the network. A ranked
  run needs the network only to start (ADR 0005).
- **Calm.**
  > "Engagement here never means pressure: no streaks that punish, no countdowns, no guilt, no currency."
  > (`docs/roadmap/product-backlog.md:46`)
- **Totals, never a person.** Telemetry is first-party, technical and visible to the player (ADR 0015).
- **Games are guests.** A game is sandboxed, declares what it needs, and never talks to the server directly
  (ADR 0002, 0040, 0050).
- **Humans make final decisions.** Agents draft and humans approve: assets, rejected results, account deletion
  (ADR 0031, 0038, 0051, 0052).

### Non-goals

(`docs/vision.md:51-57`, ADR 0057 "Not done")

- No ads, no in-app purchases, no subscriptions, no monetisation of any kind. PB-08 (voluntary support) would need a
  change to the vision first.
- No third-party analytics or scripts.
- No free-text chat, social feed, friends list, or content uploaded by players. Online rooms have preset reactions
  only.
- No real-time action multiplayer. Turn-based tables are the goal.
- No native apps: "the installed PWA is the app".
- No scale beyond what one API instance serves.

## 3. Audience and actors

- **Primary audience:** players aged 16 and over who have used web apps before. A child plays through a parent's
  account. Family mode is "a layer, not the front" (ADR 0057; `docs/vision.md:17-19`).
- **Languages:** Vietnamese is the face, English is the support (ADR 0047).
- **What a 16+ player needs** (`docs/vision.md:31`):
  - play in seconds without signing up, and see what a game is before starting it;
  - a name only when others will see it;
  - an account only when it is worth it: to keep progress, to play on another phone, to appear on a board;
  - a link that brings a friend to the same table or the same game.

| Actor | What it is | Source |
|---|---|---|
| **Device profile** ("Hồ sơ trên máy này") | A guest tied to one browser or installed app. No email, no public ID, no public board, no age. Can later move into an account and keep its id. At most 5 per device. | `identity.md:637-655`, ADR 0043 |
| **Account** | A person who signs in. One verified email that nobody else sees. Owns 1–5 profiles: the first is created with the account, and the last cannot be removed. | `identity.md:100-104`, ADR 0023 |
| **Profile** | One player. A free, non-unique name (≤ 64 characters), an avatar and an optional 4-digit PIN. Saves and scores belong to the profile. | `identity.md:107-118` |
| **Public ID** | 12 digits with a check digit, shown as `1234 5678 9012`. It never changes. It is an address, not a secret and not a way to sign in. | `identity.md:109-112` |
| **Child** | A profile with an age band, never an account. The account owner acts as the parent. | ADR 0023 |
| **Community** | The group an invite code belongs to. An account remembers one community, and communities have their own boards. | ADR 0028 |
| **Seat, host, spectator, invitee** | The roles at an online table. | `rooms.md:36-46` |
| **Platform staff** | Owner, admin, moderator and viewer, working in a separate console. | ADR 0027 |
| **Studio member** | A contributor or a reviewer of assets. These roles are separate from the platform roles. | `asset-studio.md:257-282` |
| **Agent** | A named, token-holding automated user with closed scopes. | ADR 0052 |
| **Game creator** | A human or AI agent building a game against the contract. | `game-contract-v1.md` |

**Identity levels.** There are three: `any` < `named` (a name others see) < `account`. The highest level asked for
by the game, the feature or the link wins (ADR 0043, `entry-links.md:15-25`).

## 4. Surfaces

There is one domain, with one host per trust boundary and one path namespace per component (ADR 0042). A new host
needs an ADR.

| Surface | Who | Notes |
|---|---|---|
| Players' host: public pages + app + API | players | The public pages are indexed; the app is not |
| `games.` | game builds | A separate registrable host, sandboxed, with no session (ADR 0039, 0040) |
| `console.` | staff | Its own sign-in, with TOTP required |
| `studio.` | asset contributors and reviewers | Its own sign-in |
| Assets library | games, at build time | Approved pack blobs |
| Docs | developers and agents | English |
| `status.` | everyone | Hosted outside Tò He's own infrastructure |
| `notify.` | email | A sending subdomain, to protect reputation |

## 5. Player experience

### 5.1 First visit and the door

- **[LIVE] The door.** With no session, the first screen shows **Chơi ngay** ("play now") first, then **Đăng
  nhập** ("sign in"), then *Tạo tài khoản* ("create an account") as a link. The door has no tab bar.
  - Choosing *Chơi thử trên máy này* creates a device profile with a suggested name and avatar.
  - A returning device sees *Chào lại, <name>* and *Chơi tiếp <game>*.
  - Links to a game or a table skip the door.

  (`surfaces.md:179`, ADR 0055, 0057)
- **[LIVE] Sign-up only after value:**
  - after the first finished game, a *Giữ điểm này?* ("keep this score?") card;
  - on the second visit or the second game, a quiet banner;
  - never during a game, and *Để sau* ("later") hides it for 7 days;
  - signing up carries the device profile and its progress across.

  (`surfaces.md:189`)
- **[LIVE] Shared device.** After 30 minutes unused, when there is more than one profile, the app asks once who is
  playing. Switching from a child's profile to an adult's needs the PIN. When the session ends, the app says so and
  never falls back silently to the device profile (`surfaces.md:181-183`).

### 5.2 The shelf ("Sạp")

- **[LIVE] Sections.** The app's first tab is **Sạp** (a small stall). From the top:
  1. who is playing, and *Nhập mã* ("enter a code");
  2. the tables the player sits at;
  3. invitations;
  4. *Chơi tiếp* ("continue"): a cover and one button;
  5. *Gần đây* ("recent"): up to 6 games;
  6. search, plus 4 tags: Giải đố, Bài, Phản xạ, Chơi cùng;
  7. every game as a cover card with a visible *Chơi*.

  A section with nothing to show is hidden (`surfaces.md:108, 189`).
- **[LIVE] Tiles.** A game tile has a 16:9 cover, a name, a hook of at most 60 characters and a Play button. Two
  columns on a phone, four to six on a computer, and never stretched to fill a row. The age is not on the tile
  (ADR 0057).
- **[PLANNED] Collections and search pages,** once there are about 8 games (`surfaces.md`, "Where things stand").

### 5.3 Public pages, SEO and GEO

- **[LIVE] Two zones on the players' host:**
  - **Discover** (indexed): `/`, `/games/<id>/`, `/guides`, `/faq`, `/about`, `/family`, `/promise`, `/terms`,
    `/privacy`, each mirrored under `/en/`.
  - **Play** (not indexed): `/play`, `/together`, `/account`, `/play/<id>`, `/s/…`, `/r/…`.

  (`surfaces.md:45-50`)
- **[LIVE] Home `/`** is a shelf with:
  - a hero with one game, *Chơi ngay* and *Rủ bạn* ("invite a friend");
  - "Đang mở" (open now);
  - a one-line trust strip;
  - *Chơi tiếp* and *Mới tuần này* ("new this week");
  - a *Rủ bạn* band;
  - all games, with tags.

  (ADR 0057)
- **[LIVE] Game store page** `/games/<id>/`:
  - a cover, the hook, Play and *Rủ bạn*;
  - facts as chips;
  - three screenshots or a clip;
  - how to play, in three lines;
  - other games;
  - the age, under "Phù hợp".

  Each game owns its page source, so a new game brings its public page with it (ADR 0047, 0057).
- **[PLANNED] Drawn cover art.** Covers are temporary screenshots in a shared frame for now (V5;
  `plans/launch-review/illustrator-brief.md`).
- **[LIVE] Build-time page checks.** Every page needs a title, a description, a canonical link, preview tags, an
  `<h1>` and JSON-LD, or the build fails. There is also an `llms.txt`, and robots content signals `search=yes,
  ai-input=yes, ai-train=no` (ADR 0047).
- **[LIVE] Link previews** for chat apps, in the language of whoever made the link.

### 5.4 Launch and play

- **[LIVE] Full screen.** A game plays full screen, with no frame. A loading screen shows the game's icon and name
  until the game's menu is open (`game-launch-flow.md:25-26`).
- **[LIVE] Back follows the path the player took:** catalog → game → lobby → table → replay. Each level is a history
  entry, so Android's Back steps one level. Every non-root screen has a "←", because an installed iPhone app has no
  Back (`game-launch-flow.md:62-64`).
- **[LIVE] Orientation.** The app never locks orientation; each game declares its own. A portrait game on a phone
  held sideways shows "Xoay dọc máy để chơi" ("turn the phone upright to play").
- **[LIVE] Navigation.** A bottom bar with 3 tabs on a phone: **Sạp · Chơi cùng · Tôi**. A left rail from tablet width.
  Content up to about 1440 px wide. A phone held sideways under 500 px high gets the rail and a compact header
  (`surfaces.md:100-133`).

### 5.5 Offline, install and updates

- **[LIVE] Offline.** Saves and scores go to on-device storage first.
  - A game never opened before says "Trò này cần mạng để mở lần đầu." ("this game needs the network the first time")
    after a 3 s grace period.
  - The offline strip says "Đang mất mạng. Trò đã mở trước đó vẫn chơi được." ("offline; games opened before still
    play") (`game-launch-flow.md:87-95`).
- **[IDEA] PB-16:** a service worker on the games origin, so that every game plays offline. Until that exists, no
  page may claim offline play.
- **[LIVE] Install offer.** It appears after the first finished game, once per visit, and stays silent for 14 days
  after a "no".
  - **Android:** a "Cài Tò He" ("install Tò He") card.
  - **iPhone and iPad:** a three-step sheet that names the buttons to tap.
  - **In-app browsers** (Zalo, Messenger, Facebook): an "open in browser" strip.
  - **Any time:** from Tôi → "Cài app".

  (`overview.md:110-135`)
- **[LIVE] Installed-app details** (`surfaces.md:184-224`):
  - the start URL is `/play`;
  - the app asks for persistent storage;
  - opaque icons plus a maskable one;
  - long-press shortcuts: a game, Chơi cùng, Nhập mã;
  - a link opened while the app is installed focuses the existing window.
- **[LIVE] Updates.** A new version is never applied during a game, at a table or in a replay. It is applied silently
  on a tab's own screen when nothing is in progress; otherwise a *Tải lại / Để sau* ("reload / later") notice appears
  (`surfaces.md:182, 194`).
- **[LIVE] Cold start.** A skeleton paints before any script runs. The session call has a 3 s timeout, after which
  play continues with the cached session (`surfaces.md:203-210`).

### 5.6 Saves and progress sync

- **[LIVE] Background sync.** The app syncs when a screen opens and when the device comes back online.
  - Before a game starts, it pulls the newest saves, waiting at most 2.5 s.
  - A save not yet pushed is never overwritten.
  - Every scored run is stored, so scores never conflict.

  (`progress-sync.md:15-31`)
- **[LIVE] Device profiles** keep everything on the device until they are linked to an account. "A device that never
  comes online keeps its progress to itself; nothing is lost when it does."
- **[LIVE] Save budget.** 64 KB of JSON per game by default. A game may declare up to 1 MB. "The budget is a
  guardrail, not a target" (ADR 0059).

### 5.7 Languages

- **[LIVE] Public pages:** Vietnamese at `/`, English at `/en/`, with `x-default` → `/en/`. A VI | EN switch leads to
  the same page. A non-Vietnamese browser gets a suggestion, never a redirect (ADR 0047).
- **[LIVE] In the app,** language is a setting (Tôi → Ngôn ngữ), not a path. With no setting it follows the entry
  page's `?lang=`, then the browser, then Vietnamese.
- **[LIVE] Names and terms.** Proper names and established terms stay in English inside Vietnamese text. Each game
  has a standard name, plus optional names and descriptions per language (ADR 0048).
- **[PLANNED] Legal pages in English.** Terms and privacy in English before launch. When the two versions differ,
  the original language wins, in the user's favour.
- **Console and developer docs:** English only. [IDEA] PB-12: finish moving the console from Vietnamese to English.

### 5.8 Look, theme and voice

- **[LIVE] Light and dark themes** from shared design tokens (ADR 0013).
  - The theme follows the device, or a choice in Tôi, with no flash before first paint.
  - Raw palette colours are banned; every colour is a token.
  - Every screen is checked for contrast in both themes.
  - Games are told the theme and may follow it.
- **[LIVE] Look** (ADR 0057):
  - **Colours:** paper and ink; gấc red for actions, turmeric for new, leaf for together; warm charcoal in dark.
  - No gradients or glows.
  - **Cards:** a 1.5 px ink border with a hard offset shadow.
  - Be Vietnam Pro type, with headings in sentence case.
  - The hand-made toy character stays.
- **[LIVE] Voice** (`docs/conventions/voice-and-look.md`):
  - Two registers.
    - **16+ (the default):** short and a little dry. No "cả nhà", "bé" or "bố mẹ" (family words).
    - **Family:** only in `/family` and in profile management.
  - Every screen goes through a checklist, including: "the first screen shows a game, not only a logo".

## 6. Accounts, profiles and family

### 6.1 Sign-up and sign-in

- **[LIVE] Sign up with an email code.** The player must be 16 or older and accept the terms. The account stores the
  terms version and asks again when the terms change (ADR 0025, `identity.md:125, 633`).
- **[LIVE] Email and password flows:** sign in with a password, reset a forgotten password by email code, and change
  the sign-in email with a code sent to the new address (`identity.md:246, 352, 384`).
- **[LIVE] Google, GitHub or a generic OpenID Connect issuer.**
  - A provider is linked by its subject, never by matching email.
  - Linking and unlinking need step-up level 2.
  - The last way in cannot be removed.
  - The account's email is told when a provider is linked or unlinked.

  (ADR 0026, `identity.md:271-313, 612-616`)
- **[LIVE] Registration mode.** The operator sets it at run time: open, invite-code only, or closed. Each sign-in
  method can be switched off (ADR 0028).
- **[LIVE] Optional proof of work** before an email code is sent, behind a console switch (ADR 0037).
- **[IDEA] PB-15:** sign in with Zalo.

### 6.2 Profiles

- **[LIVE] Managing profiles.** Add, rename and delete profiles behind the parent gate (step-up level 1).
- **[LIVE] Name filter.** Offensive names are refused, matched the way people actually write them (ADR 0035).
- **[LIVE] Moving a device profile.** It can move into an account, or to another device with a one-time transfer
  code. A merged id stays reachable as an alias (`identity.md:682, 859, 948`).
- **[LIVE] Deletion.**
  - A profile is deleted at once.
  - An account is deleted 7 days after the request, and then it waits for an admin. Deletion is never automatic.
  - Everything that belongs to the account goes with it.

  (ADR 0034, 0038)

### 6.3 Family and child safety

All of these are [LIVE] (`identity.md:621-634`, `integrity.md:291`, `entry-links.md:110, 166`, ADR 0043):

- **Manage PIN.** A 6-digit PIN guards profile management (step-up level 1). Moving from a child's profile to an
  adult's needs it too.
- **Age-filtered catalog.** A child sees only games whose `minAge` is at most the lower bound of the child's age
  band.
- **Playing with strangers.** "Chơi online với người ngoài" ("play online with outsiders") is **off** for a child by
  default: the child plays only at the account's own tables unless the owner turns it on.
- **Public boards.** A child appears on public boards only after the owner confirms that they asked the child.
- **Visibility.** A child's ID cannot be found from outside the account, and a child can be invited only within the
  account.
- **Links.** A link made by a child shows no name in its preview, and resolves as revoked while the online switch is
  off.
- **Under-16 device profiles** may continue with a parent's permission, which the parent confirms.
- **[IDEA] PB-11:** a visible kids mode.

### 6.4 Sessions and step-up

These are [LIVE] (`identity.md:445-524`):

- **Player session.** 90 days, sliding. It is checked against the account's security stamp every 5 minutes, so a
  password reset ends other sessions within 5 minutes.
- **Console and Studio sessions.** Each has its own 12-hour session that does not slide.
- **Two step-up levels for two threats:**
  - **Level 1:** a child on a shared phone. A quick PIN is enough.
  - **Level 2:** someone holding a session who is not its owner. They must give a password or an email code.

  Each level lasts 10 minutes on the device.

### 6.5 Limits

| Rule | Value | Source |
|---|---|---|
| Email code | 6 digits, single use, tied to its attempt, valid 15 min, 5 tries | `identity.md:241` |
| Codes sent to one address | 1 per minute, 5 per hour | `identity.md:609` |
| Wrong passwords | 10 lock the account for 5 min; a reset ends the lock | `identity.md:629` |
| Manage PIN | 6 digits; 5 wrong lock it for 5 min | `identity.md:645` |
| Profile PIN | 4 digits, rate-limited | `identity.md:623` |
| Per IP | 10 per minute in each of 3 buckets: sign-in or code request, typing a code, PIN or parent gate | `identity.md:644` |
| Proof-of-work token | 5 min | `identity.md:222` |
| Transfer code | single use, within 10 min | `identity.md:639` |
| Profile renames | 5 per 24 h (moderators: unlimited) | `identity.md:597` |
| Device profiles | ≤ 5 per device; unused ones and unseen devices are deleted after 90 days | `identity.md:637, 640` |
| Retention | sent-email records 30 days; audit log 1 year | ADR 0034, 0038 |

### 6.6 Privacy and security goals

These are [LIVE]:

- **No account discovery.** No response reveals whether an email address has an account: decoy attempts, the same
  answer and the same timing (`identity.md:610`).
- **Accounts see only their own.** An account sees only its own profiles; another account's profile is "not found".
  Email and age band are shown to nobody.
- **Suspended accounts vanish.** A suspended account has no way in and is invisible: off the boards, its links
  revoked, its ID not found.
- **Device profiles stay private.** Results from a device profile never reach public boards.

## 7. Entries and links

- **[LIVE] Every way in is an "entry":**
  - a table code `/r/<6 digits>`;
  - a share link `/s/<8 chars>`;
  - a game;
  - a site page;
  - a community invite;
  - a profile ID.

  Links never carry a free path, so there is no open redirect (`entry-links.md:15-38`).
- **[LIVE] Share links.** Make, list, change expiry and revoke them. Each shows how many times it was opened and
  played, and how many accounts it brought; counts below 3 are shown as "—".
  - Up to 30 a day per profile.
  - Expiry 30 days by default, from 1 hour to 90 days.
  - An optional maximum number of uses, from 1 to 1000.

  (`entry-links.md:40-60, 189-200, 333`)
- **[LIVE] Previews.** Previews are made for chat apps. A private table's card never reveals that the table exists.
- **[LIVE] One "Nhập mã" box** takes either kind of code, or a pasted link. A **"Rủ bạn"** share sheet includes a QR
  code.
- **[LIVE] Deep links into a game.** A game can ask for an entry link that opens a place inside the game, with a
  payload of at most 2 KB (ADR 0045).
- **[PLANNED] Joining a community from an entry** (`entry-links.md:23`).

## 8. Playing together: online rooms

- **[LIVE] Model.** Tables are turn-based, and the server referees them using the game's own pure rules module. The
  platform owns the room; the game owns the table (ADR 0016).
- **[LIVE] Lobby** (`rooms.md:74-85`):
  - **"Chơi nhanh"** (quick play): join the fullest public room that is waiting, or open a new one;
  - a live list of open tables;
  - **"Chơi với máy"**: play offline against bots.
- **[LIVE] Rooms** (`rooms.md:115-128, 286-300`):
  - public or private; join by code or link;
  - the host controls bots, seats, options, kicking, passing the host role and locking the table;
  - who may sit is set per table: `named` (the default, device profiles included), `account` only, or `own` (the
    host's account only).
- **[LIVE] Invitations.**
  - A profile is invited by its public ID.
  - The profile's owner chooses who may invite it: anyone with the ID (the default for adults), people it has played
    with, or only its own account.
  - An invitation lasts 10 minutes.
  - Limits: 20 ID lookups an hour; 20 invitations to other accounts an hour; at most 10 invitations waiting for one
    profile.

  (ADR 0033, `rooms.md:201-216`)
- **[LIVE] Spectators.** Off by default. They see public information only.
- **[LIVE] Reactions.** 8 preset reactions, at most one every 1.5 s per seat. No typed chat.
- **[LIVE] Turn timer.** Off, 15, 20, 30 or 60 s; 20 s by default.
- **[LIVE] Reconnect.** The seat is held, then a bot plays it.
- **[LIVE] History.** Personal statistics and the last 20 hands. A replay can be seen only by those who played it.
  A hand's cards are seen by its seat only (ADR 0017, `rooms.md:250, 331-339, 430`).
- **[LIVE] Bots.** The game declares its levels: easy, normal (the default) and hard. Bots fill seats at the start,
  take over a disconnected seat and finish the hand for someone who leaves. They never keep a room open.
- **[LIVE] Room lifetime.** A room closes after 30 minutes idle. A closed code is not reused for a day. Code lookups
  are limited to 20 a minute per profile.
- **[IDEA] Playing together** (`product-backlog.md:38-53`):
  - PB-01: a family table with a permanent code;
  - PB-02: invitations that show the open seats;
  - PB-03: a shared TV screen with phones as controllers;
  - PB-04: tables played over several days;
  - PB-05: result-card preview images;
  - PB-09: "your turn" Web Push.

## 9. Leaderboards and integrity

- **[LIVE] Three boards:**
  - the account's own (*Nhà mình*);
  - the community's (*Cộng đồng*);
  - the whole server's (*Toàn Tò He*).

  Each comes by week or by all time. Public boards show the top 50, plus the viewer with 2 places on each side
  (`integrity.md:117+, 300`).
- **[LIVE] Named boards.** A game may open a named board with a short label, for example a streak board (ADR 0058).
- **[LIVE] Ranked runs.** The server deals the seed and replays the moves to verify the score (ADR 0030).
- **[LIVE] Trust levels:** reported → checked → verified, or held, or rejected (`integrity.md:14-22, 80-87`).
  - **Hold rule 1:** a weekly best more than 5× the profile's best, once the profile has 10 runs, is held.
  - **Hold rule 2:** more than 60 runs in 10 minutes are held.
- **[LIVE] Principles** (`integrity.md:22-24, 284-291`):
  - Automation only *hides* results.
  - Rejecting needs hard proof.
  - Suspending an account is a person's decision.
  - Players see where their results stand.
  - Reviewers cannot decide on their own account's results.
  - Every decision goes into a log that cannot be changed (ADR 0031).
- **[IDEA] PB-06:** a daily challenge with a seed from the server and a household board.

## 10. The game platform (for game creators)

### 10.1 What a game is

These are [LIVE] (`docs/contracts/game-contract-v1.md`):

- **A folder of static files:** an entry HTML file, `game.json` and assets. Every URL in it is relative. It is served
  at `/<id>/<version>/`.
- **Immutable builds.** Any change means a new semver version (ADR 0007).
- **One contract.** The **Game Contract** is the only interface between a game and the platform. A game can be
  written in anything that runs in a browser. There is a JS SDK, and a raw `postMessage` protocol for engines that
  are not JS.
- **"A game declares what it depends on"** (ADR 0050). The manifest declares:
  - capabilities (`save`, `scores`, `rooms`, `shell`, `ranked`);
  - identity level;
  - entries;
  - orientation;
  - themes;
  - size budget and save budget;
  - asset packs.

  The platform rejects calls the game did not declare.
- **Guardrails no declaration can lift:** the sandbox, the CSP, immutable builds, and only Tò He's own origins.

### 10.2 A game must and must not

These are [LIVE] (`game-contract-v1.md:267-289`).

**A game must:**
- wait for `init`;
- persist only through `save()`: no localStorage, IndexedDB or cookies;
- take all randomness from the `seed`;
- stop on `pause`;
- respect `muted`;
- follow the theme, and meet WCAG AA contrast;
- work at 320 px wide, with touch, without hover, and inside safe areas.

**A game must not:**
- make a network request outside its own folder: no CDNs, fonts, analytics or ads;
- use `eval` or inline scripts;
- open pop-ups or navigate the top window;
- submit forms;
- assume the hub's origin;
- call the platform API. The hub calls it on the game's behalf.

### 10.3 What the platform gives a game

These are [LIVE]:

- saves that follow the player across devices;
- scores and live runs (ADR 0014);
- online turn-based rooms with server refereeing (ADR 0016), and replays (ADR 0017);
- ranked runs (ADR 0030) and named leaderboards (ADR 0058);
- entries and share links (ADR 0044, 0045);
- identity levels (ADR 0043);
- the theme, the locale and the settings;
- telemetry for free: errors, frame times, renderer events, plus counters the game defines.

### 10.4 Conformance

[LIVE] **A game is valid "if and only if it passes the kit".** The kit runs the build on its own origin, with the
production CSP, inside a fake hub. It checks:

- the handshake within 10 s;
- random taps, pause and resume, and a theme switch;
- contrast in every theme;
- no errors, and no requests outside the game's folder;
- the telemetry budget;
- rooms: bots play to the end deterministically, with `Math.random` and `Date.now` throwing;
- shell screens at 6 sizes;
- ranked replays;
- hostile entry payloads;
- asset hashes and licences;
- orientation sizes.

It writes screenshots for a human to look at (`game-contract-v1.md:384-447`).

### 10.5 Versioning the contract

These are [LIVE] (`game-contract-v1.md:458-478`, `platform-api.md:36-37`):

- **Protocol number.** `protocol` is an integer. A change that adds only optional things keeps the number. A breaking
  change gets a new number, and the hub supports N and N−1 until every game has moved.
- **Contract changes** need an ADR, the docs and conformance, in the same change.
- **API changes** must not break a hub that phones still have cached. The order is: add the new shape, ship the hub,
  then remove the old shape.

### 10.6 The game kit and shell

These are [LIVE] (ADR 0012, 0018–0020; `game-shell.md`, `game-fx.md`):

- **Two stages per game.**
  - **Menu stage:** title, settings, how to play, leaderboard, online play, and the only way back to Tò He.
  - **Play stage:** loaded lazily, saved, and destroyed when left.
- **One Menu button** over play. It opens a quick panel that changes settings in place.
- **The kit also provides:** a HUD, a first-time tutorial, sounds, haptics, "juice", and layout helpers.
- **Effects.** Hit effects are pre-rendered sprite sheets, with their timing kept as data (freeze, shake, push). This
  was chosen over a runtime simulation for predictable performance on phones.

### 10.7 The new-game flow

[LIVE] (`docs/guides/create-a-game.md:10-80`):

1. `SPEC.md` first, and it is reviewed.
2. Scaffold from the minimal reference game.
3. Register the game.
4. Rules as pure functions, with a random-play bot test.
5. Content as typed data catalogs, with reference and schema checks.
6. Two stages: menu and play.
7. Orientation and layout.
8. Verify, then run conformance.
9. Public pages in each language, with OG images.
10. Play it on a phone.

## 11. Asset Studio

These are [LIVE] (ADR 0051, 0053, 0054; `docs/architecture/asset-studio.md`):

- **Purpose.** A Studio of Tò He's own, where agents (mainly) and people make, check and submit assets. A reviewer
  approves them with a second factor. Games pin packs at build time.
- **Packs.** A pack is versioned with semver:
  - changed pixels are a patch;
  - an added asset is a minor;
  - a removed, renamed or resized asset is a major.
- **Asset kinds:** image, spritesheet, tileset, audio, font, palette.
- **Provenance** is recorded on every asset: `pack`, `upload`, `ai` (with vendor, model, prompt and seed) or `code`.
- **Lifecycle:** draft → submitted → approved, or rejected with a reason.
  - An approved version can later be deprecated or withdrawn.
  - Withdrawing takes the owner, a second factor and a reason.
  - An approved version never changes.
  - A draft not submitted within 30 days expires.
- **Styles** are an "art bible": palette, tile size, view, outline and samples. A style must be approved before any
  pack that uses it can be approved. There is a default style, and a game may choose another or make its own.
- **Licences:**
  - **allowed:** CC0, CC-BY-4.0, OFL, MIT, BSD, Apache, internal;
  - **CC-BY-SA:** the owner decides each case;
  - **never:** NC, ND, "personal use", or unknown;
  - **AI-made:** only from a vendor whose terms were checked;
  - **credits** are generated from each game's lock.
- **Automated checks** run on every upload, submit and approval:
  - format and magic bytes;
  - size and pixel limits;
  - tile multiples and frame grids;
  - palette and alpha;
  - Wang edges;
  - licence and attribution;
  - semver against the previous version.

  Metadata is stripped.
- **What a human reviewer checks:**
  - suitable for children;
  - not a near-copy of a known IP;
  - in the style;
  - readable at real size, in light and dark;
  - a plausible source.
- **How a game uses assets:**
  - exact versions;
  - a committed lock with sha256 hashes;
  - typed, generated keys;
  - a generated credits file.

  Delivery is `bundle` only. [PLANNED] `precache` and `on-demand` delivery (deferred).
- **Roles:** `contributor` and `reviewer`, granted by the owner in the console.
- **The `tohe-studio` CLI:** style list, pack init, import from known free packs, draw with code, prepare, check,
  submit and status.
- **[PLANNED]** An MCP server, and an AI `generate` command with a swappable vendor. Its budget is deferred.
- **Pilot.** The `farm-tiny@1.0.0` pack was approved, and the Vườn Rau game shipped on it. Owner, 2026-10-31: the MVP
  works.

## 12. Agents as users

These are [LIVE] (ADR 0052; `docs/architecture/agent-tokens.md`):

- **Named agents with tokens.** Tokens are shown once and stored only as a hash. They expire after 30 days by default
  (1–90 days) and can be revoked. Disabling an agent revokes all of its tokens.
- **Audit.** Every use is audited, refusals included.
- **Scopes.** The list of scopes is closed. Today the only scope is `studio.draft`: create drafts in the Studio.
- **What no agent ever gets,** enforced by tests:
  - players' data;
  - sign-in;
  - power over people: roles and tokens;
  - final decisions: delete, approve, deprecate, withdraw;
  - secrets and settings.

## 13. Operator console

These are [LIVE] (ADR 0027, 0042; `docs/architecture/admin.md`):

- **Its own host and sign-in.** Sign-in needs email, a password and a TOTP code. A 12-hour session. Step-up level 2
  for sensitive actions. In production an access proxy sits in front of it.
- **Roles:** owner, admin, moderator and viewer. Code checks permissions, never role names. The platform always keeps
  at least one owner. The first owner is created with a one-time setup token.
- **Pages:**
  - overview counts;
  - games;
  - device health;
  - system: build, migrations, workers, and settings without secrets;
  - users: find, suspend, sign out everywhere, delete after 7 days;
  - review of results the integrity engine held;
  - share links;
  - communities and invite codes;
  - sign-in methods, registration mode, and the proof-of-work switch;
  - Studio members;
  - agents;
  - audit log;
  - security (2FA).
- **Moderation:** rename a profile, hide it from public boards, take it off tables, revoke its share links.
- **Audit log.** Every admin action is logged and kept for 1 year.

## 14. Telemetry, metrics and health

These are [LIVE] (ADR 0015, 0036; `telemetry.md`, `metrics.md`):

- **Device telemetry principles:**
  - technical data only, never personal data;
  - visible to players, who can see the last batch sent;
  - three switches (server, account, device), all on by default, with a notice;
  - first-party only, light, and never in the way.
- **Device ID and retention.** The device id is renewed every 30 days. Raw telemetry is kept 30 days, roll-ups 1
  year.
- **Per-game data.** Errors, frame times and renderer fallbacks come for free. A game may add its own named counters
  and metrics.
- **Health report.** Turns telemetry into "Worth a look" findings and a newcomer funnel, for the owner and for agents.
  Agents may propose fixes; they never act on them.
- **Server metrics** sit on a separate internal port that is never public. Device telemetry is never mixed into them.
- **[PLANNED]** CSP and crash reports (PB-18), comparison since the last deploy, and a Grafana export.

## 15. Email and status

- **[LIVE] Transactional email** goes through an outbox, with 6 tries spread from 1 minute to 6 hours, over an SMTP
  relay (ADR 0022).
- **[PLANNED] Sending subdomain.** Move sending to a subdomain of its own (`notify.`), to protect reputation. The
  steps are listed in `mail-and-status.md`, but they are not confirmed as done.
- **Status page** outside Tò He's own infrastructure (`status.`), so it stays up when Tò He is down. Whether it exists
  is not clear from the docs; see §22.

## 16. Operations requirements

- **[LIVE] Self-hostable by others.** Public prebuilt images and a chart, with no build needed. The operator brings
  their own database and secrets. Games must be served from a host other than the hub's (`self-hosting.md`).
- **[LIVE] Four environments:**
  - **dev:** throwaway data;
  - **CI;**
  - **UAT:** real family data;
  - **prod.**

  (`environments.md:13-24`)
- **[LIVE] One build, promoted by tag.** Nothing is built after `main`, and prod runs only what ran on UAT (ADR 0041).
- **[LIVE] The owner's words gate releases:** "merge", "deploy" (to UAT) and "lên prod" (to prod).
  - Release checks run before tagging, and read-only checks after a deploy.
  - No migrations by hand, no `kubectl` or `helm` by hand, no patching prod.
- **[LIVE] Offline first** applies to operations too. Games keep working when the API is down.

## 17. Agent-first development model

The owner wants this kept in a rebuild, because the platform is built mainly by AI agents. These are [LIVE]
(`docs/guides/opencode-workflow.md`, `working-with-agents.md`, ADR 0056):

- **The docs are the spec.** Spec first. An ADR for anything expensive to reverse. Plan spaces for big changes.
- **The loop:** sync → classify → research → spec or packet → build → verify → review → PR → merge → release → log.
- **Risk tiers:**
  - **T1:** the master approves, and the owner reviews the diff.
  - **T2:** the owner reads the packet before the build.
  - **T3** (contract, identity, security, schema, a new service or dependency): the owner decides before any code is
    written, and there is an ADR.
- **Research depth:** R0 to R3. R2 is a written note with sourced facts, options, cost, licence and risk. R3 is a
  time-boxed spike.
- **The work packet** holds: goal, docs, scope in and out, done-when, claims (the narrowest paths), gates, rollback
  and open questions. "No packet, no worktree."
- **PR size:** at most 12 files and 400 lines, not counting generated files.
- **Gates V0–V4:**
  - **V0:** lint on each edit.
  - **V1:** the package's typecheck and tests.
  - **V2:** the full `verify`.
  - **V3:** checks for the kind of change: screenshots in light and dark at 360 px, conformance, regenerated files.
  - **V4:** release checks.

  The PR carries its evidence.
- **Roles:**
  - **master:** plans, writes packets, reviews every diff, commits, and merges or deploys on the owner's word;
  - **scout:** read-only search;
  - **builder:** one PR per packet;
  - **chore:** mechanical changes;
  - **reviewer:** read-only review.

  Workers never commit, deploy or decide design. At most 4 workers at once.
- **Stop rules:**
  - a change to the contract, identity, security or schema;
  - a new dependency or service;
  - a destructive action, or a write to prod;
  - an ambiguous spec;
  - the same fix failing twice;
  - a change over the size cap;
  - a check that would have to be weakened;
  - a failure nobody can explain.
- **Hygiene:**
  - a junk-PR list;
  - a `Docs:` line on every PR;
  - a drift audit every 10 PRs;
  - 6 metrics reviewed every 10 PRs.
- **Tool-neutral.** The rules live in docs, and the gates live in the repo. Tool folders (`.claude/`, `.opencode/`)
  are only adapters.
- **Never weaken a check to make it pass. Never hand-edit generated files.**

## 18. The games

Every game in the old repository is listed here, with its version there. A rebuild decides which ones to bring back.

### Chạm Chấm / Tap Dot (`hello`, 1.4.6, ages 3+)

The minimal reference game. Tap a shrinking dot as many times as you can in 20 s. It uses the whole Game Contract.
Solo, with a score board.

### Ghép Khối / Merge Blocks (`merge-block`, 3.0.0, ages 3+): the reference real game

- **Core.** Fire numbered blocks up into a 5×7 rack that hangs from the ceiling.
  - Equal neighbours merge (×2^k) and chain.
  - A pressure gauge fills up. When it is full, the machine shakes, and every row slides to the centre and merges.
  - Blocks of 256 or more ship out through the top chute.
  - The game ends when every bottom cell is blocked (the jam).
- **Modes:**
  - **Cổ điển** (classic): endless, and ranked with a server-verified replay.
  - **Ca làm** (shift): 3 orders. After each order the player picks 1 of 3 machine parts for that run. Unranked.
  - **Ca hôm nay** (today's shift): a seed from the local date, a streak, and a share or challenge link.
  - **Thư giãn** (relax): no pressure, no jam, nothing saved.
- **Meta: "Xưởng"** (workshop).
  - Scrap is earned by play, and XP comes from score.
  - 6 machine levels, from Tập sự to Bậc thầy.
  - Blueprints and cosmetic palettes.

  Never bought, and it never makes the classic mode easier.
- A brand mascot, "Máy Ghép".
- **Status:** [LIVE], 3.0.0. Owner: "ok làm tất".

### Chạm Ghép / Tap Merge (`tap-merge`, 0.9.1, ages 3+)

- **Pitch.** The owner's variant of Ghép Khối, in the genre of "Get 10" and "2248", made for children: "a game to open
  and play without thinking".
- **Core.** A full 5×7 board.
  - Tap a block, and its whole group of equal blocks, connected in 8 directions, merges into it.
  - The sum is rounded up to a power of two.
  - Blocks fall and refill from the top.
  - A **rising floor** retires small numbers, with a bonus, once big blocks exist.
  - A shuffle rescues a stuck board.
  - No timer, and nothing merges on its own.
- **Modes:**
  - **Vô Tận** (endless): the only ranked mode.
  - **Hành Trình** (journey): 3 chapters × 8 levels.
    - Each level is a snapshot of a real run, with a target block and a par for stars.
    - The next chapter opens at 6 of 8 levels.
  - **Mỗi Ngày** (daily): a budget of 120 taps, stars from the largest block, and a calendar. The monthly badge needs
    20 days and never expires.
- **Meta.** *Sổ Tay Khối*, an album of 20 block cards, plus 11 badges. Cosmetic only.
- **Status:** [LIVE]. Owner, 2026-11-08: "xong release prod".

### Lấp Ô / Fill Blocks (`fill-blocks`, 0.5.0, ages 3+)

- **Pitch.** A calm 8×8 block puzzle: no timer, no rotation, and tap-to-place for small children.
- **Core.** A tray of 3 shapes, drawn from a set of 27. Full rows and columns clear.
  - **Score:** 10 × n² × combo.
  - **Combo:** from ×1 to ×8. A miss drops it one step; it never resets in one go.
  - **Perfect clear:** +300.
- **Kindness:**
  - **Helpful draw:** while any shape still fits, a fresh tray has at least one piece that fits.
  - **"Đổi khay"** (swap tray) rescues: at most 2, earned, never bought.
  - One undo per level.
  - A hint after 8 s idle.
- **Modes:**
  - **Endless.**
  - **Journey:** 18 levels in 3 chapters (Giấy, Mực, Gấc), with move limits, 3 goals and stars.
  - **Daily:** a local daily with one scored attempt per day, and a calendar of stamps where "a missed day never
    removes a stamp".
- **Meta:**
  - 10 mastery ranks with no decay;
  - 15 achievements;
  - 6 board skins unlocked by play;
  - 5 palettes, including a colour-blind one (Okabe–Ito);
  - a streak leaderboard.
- **Status:** [LIVE] in `prod-2026-11-08.4`.
- **[PLANNED] Next:**
  - ranked endless, after a simulation for `maxMoves`;
  - a daily board on the platform (PB-06).

### Tiến Lên (`tien-len`, 0.6.5, ages 6+)

- **Pitch.** The Southern Vietnamese shedding card game, for 2–4 players.
- **Rules.**
  - 13 cards each. Beat the table or pass.
  - Bombs chop 2s.
  - Instant wins (*tới trắng*).
  - House rules H1–H9 are room options.
  - Points, never money.
- **Modes:**
  - offline against bots: Dễ, Vừa, Khó (easy, normal, hard);
  - online rooms;
  - a practice hand.
- **Status:** built and [LIVE].
- **[IDEA] Next:**
  - a series scoreboard;
  - a household weekly board;
  - more card and board games on the same rooms: Tiến lên miền Bắc, Sâm lốc, Phỏm, Cờ caro, Cờ tướng.

  (`docs/research/tien-len.md`)

### Vân Du Ký (`van-du-ky`, 1.2.0, ages 6+, dark only)

- **Pitch.** A phone-first idle card RPG. A company of guardians walks a long road.
  - "The battle board is the app — there is no home."
  - No ads, no purchases, no energy.
- **Core.**
  - 6v6 on a 6×4 hex board, where ranks and terrain matter.
  - Rounds go by speed (SPD), with auto attacks and auto-cast skills.
  - 4 elements in a cycle, 4 roles, 3 rarities.
  - Auto-advance and farming. Offline progress is capped at 12 h.
- **Growth.**
  - Company level 1–20.
  - Stars 1–5.
  - 4 gear slots, from +0 to +5.
  - Summons use earned shards, with pity at 10 and 50 pulls.
- **Content.**
  - 4 regions × 12 stages.
  - 20 heroes, 20 enemies, 4 bosses.
  - A tower of 40 floors, a daily expedition and a weekly world boss.
  - 2 events, and a light daily of 3 tasks.
  - **Dị Bản:** a six-stop roguelite rift with relics and blessings.
- **Owner choices:**
  - deep systems along few axes;
  - pixel art and an original fantasy world;
  - SFX only, no music;
  - no home or base.
- **Not in v1:** PvP, guilds, chat, public ranked, music, a light theme.
- **Status:** [LIVE], 1.2.0 in `prod-2026-11-11.1`.

### Vườn Rau / Veggie Patch (`vuon-rau`, 0.1.0, ages 5+, light only)

- **Pitch.** A tiny farm.
  - Tap to till, sow, water and harvest.
  - Sell at the stall and buy seeds.
- **Time.** Crops grow in real time, even while the game is closed. A dry crop waits and never dies. Day and night
  follow the device clock.
- **Character.** Cô Ba keeps the stall.
- **Status.** [LIVE]. This is the Asset Studio pilot; the full farm is a backlog item.

## 19. Game design principles

These are the owner's rules across games.

- **No pressure:** "No ads, no IAP, no tracking, no pressure, no dark patterns; calm and family-friendly"
  (`plans/fill-blocks/brief.md`).
- **Reasons to return without pressure:** "a reason to start a run, a reason to come back tomorrow, a reason to care"
  (`plans/merge-block-evolution/brief.md`).
- **The core stays untouched.** New modes are optional doors. The classic mode is the only ranked one.
- **A recurring shape** [A]:
  - endless (ranked);
  - a journey of levels with stars;
  - a local daily seeded by the date;
  - a cosmetic collection or mastery ranks.
- **Phone first.** One hand, portrait, 320–430 px wide, 3-minute sessions.
  - Tap-to-place is required; drag is optional.
  - Light and dark, reduced motion, and colour-blind palettes.
- **For young children:** no failure states ("a dry crop never dies"), helpful draws, rescues and hints.
- **Juice in tiers,** "tối ưu để người chơi dính hơn" ("tuned so players stay hooked") (`tap-merge/SPEC.md:10`).
- **Two stages per game, with a quick panel.** Back steps up one level (ADR 0020).
- **Build rules** (`docs/research/game-tech.md:101-130`):
  - pure logic emits events, and the view animates them;
  - all randomness is a seeded state, so any run can be replayed;
  - save after every move;
  - keep builds small. DOM/CSS beat a game engine for the board-style games: about 225 KB and 345 KB, against 1.4 MB
    for Phaser alone.
- **Iterate by playing.** The owner tunes rules after playing real builds. Tap Merge changed its rules in 0.1–0.5:
  8 directions, whole-group merges, sums rounded up, colour presets, and the rising floor.

## 20. Backlog

### 20.1 Game ideas

All of these are [IDEA] (`docs/roadmap/game-backlog.md`). The order was small games first, one per age band, and
large games later.

| Game | Genre | Age | Effort |
|---|---|---|---|
| Xếp Gạch | Tetris-like, with a calm mode that has no game over | 6+ | M |
| Rắn Săn Mồi | Snake | 5+ | S |
| Bắn Bong Bóng | Bubble shooter | 5+ | M |
| Nối Đường Ống | Pipe connect, with hand-made levels | 6+ | S–M |
| Lật Hình | Memory match | 3+ | S |
| Đếm Cùng Bé | Counting and first maths | 3–6 | S–M |
| Tô Màu | Colouring, with no score | 3+ | S |
| Sudoku Nhí | Pictures for the youngest; digits and 9×9 for adults | 5+ | M |
| Cờ Caro | Gomoku: pass-and-play, or against an AI | 5+ | M |
| Vườn Rau Mini | The full farm | 5+ | L |
| Hiệp Sĩ Tò He | A light RPG | 7+ | L |

### 20.2 Product ideas

These are from `docs/roadmap/product-backlog.md`. Product surfaces come first, then more games.

| ID | Idea | Status |
|---|---|---|
| PB-01 | Family table with a permanent code | IDEA |
| PB-02 | Invitations that show the open seats | IDEA |
| PB-03 | A shared TV screen, with phones as controllers | IDEA |
| PB-04 | Tables played over several days | IDEA |
| PB-05 | Result-card preview images | IDEA |
| PB-06 | A daily challenge with a seed from the server, and a household board | IDEA |
| PB-07 | Seasons and holidays, as decoration only | IDEA |
| PB-08 | A voluntary support badge (needs a change to the vision) | IDEA |
| PB-09 | "Your turn" Web Push | IDEA |
| PB-10 | App badge | IDEA |
| PB-11 | A visible kids mode | IDEA |
| PB-12 | The console in English | ready |
| PB-14 | Games on a domain of their own | IDEA |
| PB-15 | Sign in with Zalo | IDEA |
| PB-16 | A service worker on the games origin, for offline play | IDEA |
| PB-18 | Crash and CSP telemetry | IDEA |

PB-13, PB-17, PB-19 and PB-20 are about how it is built or run, so they are left out.

## 21. Lessons learned

These are the owner's reversals and discoveries. Read them before redesigning the same areas.

1. **Family-first surface → 16+ game shelf** (ADR 0057, 2026-10-31).
   - The owner reviewed prod and found it "khá là AI" (it looked AI-made).
   - The cause: no game art, no screenshots, no numbers and no editorial voice, so nothing that only Tò He could
     show. It was not mainly the colour palette.
   - The home page changed three times: an introduction page (ADR 0047) → a front page of sections with no games
     (ADR 0055) → the shelf (ADR 0057).
   - **Lesson:** show games first, and design from the player's side.
2. **Rejected surface directions** (ADR 0057):
   - a pure arcade portal: it looks empty with five games;
   - a full folk-craft identity: it reads as for children or for Tết, and it fights dark mode;
   - removing the door entirely;
   - a separate family app.
3. **Identity was simplified twice.**
   - Households and child profiles (ADR 0004) were replaced by one account that owns its profiles, with public IDs
     (ADR 0023). This was driven by playing with strangers and the wish for free, fun names.
   - Password-first sign-in (ADR 0011) became email-identified accounts, a manage PIN, and OAuth (ADR 0024–0026).
   - Invites were removed, then came back as community invite codes (ADR 0028).
4. **The sign-up wall.** Guests had to sign up and wait for an email before they could join a table. Device profiles
   and the `named` level removed that wall (ADR 0043, owner 2026-10-19).
5. **Game menus.** The hub's bar plus the game's own pause felt "lu bu" (cluttered). They became one Menu button and
   two stages (ADR 0018 → 0019 → 0020).
6. **Hosts.**
   - The console moved off the players' origin onto its own host and sign-in (ADR 0027 → 0042).
   - Games moved to a domain of their own (ADR 0039), then under one domain with a separate host (ADR 0040).
7. **Engine weight.** Phaser was reversed to DOM/CSS for the board-style games, saving more than 1 MB each
   (Vân Du Ký, Lấp Ô).
8. **Cold start.** With no timeout on the session call, the app could hang on "Đang tải…" for good on a weak signal.
   The fix was a skeleton plus a 3 s timeout.
9. **Contrast.** The old orange `#f97316` with white text measured 2.8:1, which fails WCAG AA. That led to the design
   tokens (ADR 0013).
10. **Save budget.** Raising the global limit was rejected; each game declares its own budget instead (ADR 0059).
11. **Weak phones.** A Galaxy A55 on Samsung Internet is the reference weak phone. It surfaced lag and a WebGL →
    Canvas fallback (ADR 0015).
12. **Heavy bots.** A spike measured about 0.3 ms per action; heavy bots are the weak spot, so bots are heuristic by
    default (`docs/research/online-rooms.md:87-116`).
13. **Tooling.**
    - Timed conformance checks flake under load, so conformance runs one game at a time.
    - CI once went red because the host ran out of inotify instances, not because of the code.

## 22. Open questions for the rebuild

These are contradictions or gaps found while extracting. The owner decides; none are resolved here.

1. **Age positioning vs. game ages.** The product targets 16+ players (ADR 0057). But most games declare ages 3+,
   and several design rules target young children. Who is the primary player of each game in the rebuild?
2. **The daily-streak rule.** Ghép Khối's daily has a consecutive-day streak, while Lấp Ô and Chạm Ghép say that a
   missed day never takes anything away. That conflicts with "no streaks that punish". Which rule is the platform's?
3. **UAT.** The spec says UAT holds real family data and gates every prod release. The owner later (2026-10-24)
   set UAT aside, to test on prod while pre-launch. That decision was never written into the spec. Does the rebuild
   keep a UAT stage?
4. **Communities.** Communities and invite codes (ADR 0028) exist, but joining one from an entry is not built.
   Keep, simplify, or drop them?
5. **Status page and `notify.` subdomain.** The docs list steps but do not confirm they are live.
6. **Scope of the first rebuild release.** Which [LIVE] areas form the MVP? A possible cut [A]:
   1. shelf and play, plus device profiles, offline saves, public pages and the Game Contract;
   2. then accounts and sync;
   3. then rooms and boards;
   4. then the Studio and the console.

   The order is the owner's call.
7. **Games to bring back.** All seven, or a subset? Ghép Khối was the reference real game, and Chạm Chấm the minimal
   one.
8. **The "Where things stand" table** in `surfaces.md` contradicts the rows above it and the surface-v2 log about what
   is done on `/`. Treat the ADRs and the plan logs as more recent.

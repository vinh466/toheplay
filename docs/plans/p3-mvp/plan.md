# P3 — MVP plan

## Goal

Turn the walking skeleton ([M0](../m0-walking-skeleton/plan.md), done 2026-12-14) and the P1 requirements into a
platform that is whole and stable **on the local stack**, with one real game, before anything goes live. The owner
changed the order on 2026-12-27 ([log](log.md)): prod waits without a date, only Chạm Ghép is ported, and a review of
the whole platform follows the port. There are three gates:

1. **Local platform, one game** (M5): Chạm Ghép plays whole on the local stack, and an agent can build, run, look at
   and test everything there by itself.
2. **Platform review** (M8): the UI/UX for 20 and more games, room for many client stacks, the architecture, and the
   refactoring they ask for.
3. **Go-live** (M2): clean prod, the privacy notice and the first invite, when the owner says so. Nothing waits for it.

P3 also settles the two specs P1 left to it ([theme and copy](../../product/requirements/play.md) and
[telemetry](../../product/requirements/play.md)) before the work that depends on them. The shared game kit pieces live
in a new framework-free package, `packages/game-ui`; shared design tokens and theme values live in `packages/ui`
`[A]`.

## Inputs

- [Roadmap](../roadmap.md), [P1 plan](../p1-product-reframe/plan.md), [M0 plan](../m0-walking-skeleton/plan.md)
- [Requirements: Play](../../product/requirements/play.md), [Games](../../product/requirements/games.md),
  [Identity](../../product/requirements/identity.md), [Ops](../../product/requirements/ops.md)
- [Game Contract](../../architecture/contracts/game-contract.md), [Play hub](../../architecture/play.md),
  [Architecture overview](../../architecture/overview.md)
- [ADR-0009](../../decisions/0009-private-app-for-friends.md),
  [ADR-0012](../../decisions/0012-sign-in-with-google.md), [ADR-0006](../../decisions/0006-stack-baseline.md),
  [ADR-0005](../../decisions/0005-environments-and-delivery.md)

## Scope

- **In:**
  - the P3 specs (`spec-play-look`, `spec-telemetry`);
  - milestones and packets for every MVP requirement, their tiers and dependencies;
  - the T3 decision gates that must be answered before their packets are written;
  - the three gates above, and what each one needs.
- **Out:**
  - implementation (Build follows each packet);
  - NEXT and LATER work beyond the short section at the end;
  - new owner decisions: every T3 point waits for the owner.

## Calls made here `[A]`

- **Order** (owner, 2026-12-27). Sign-in (M1, done) → foundation (M3, done) → the local loop and Chạm Ghép (M5) → the
  platform review (M8) → telemetry (M7) `[A]`. Go-live (M2) stands outside the order: the owner starts it. Ghép Khối
  (M4) and Lấp Ô (M6) are set aside. Milestones keep their numbers, since packets and logs cite them.
- **What waiting on prod costs.** Google's real sign-in, DNS, Cloudflare, Infisical and a real iPhone (K5c O10) stay
  unproven until go-live. CI's `delivery` run keeps the rest honest: every pull request installs the chart on a k3d
  cluster and runs the E2E suite there.
- **Kit location.** `packages/game-ui` (`@toheplay/game-ui`): HUD, synthesized sound and haptics, framework- and
  engine-free TypeScript/DOM. `@toheplay/game-sdk` stays the small protocol client (`zod/mini` only). Shared tokens
  and light/dark values live in `packages/ui`, created by the Play look work; the game kit uses the same values.
- **Port risk first.** A research packet reads the v1 games and measures Phaser 4's bundle and frame weight on the
  reference weak phone before the game ports start; adding Phaser 4 to the catalog is a T3 dependency the owner decides
  after that, with an ADR if needed. P1 records that the port cost and weight are not measured yet.
- **Contract additions.** Theme and setting-change messages are one T3 contract packet, together with the orientation
  declaration P1 §5.4 names (protocol 1 cut orientation and no REQ names it). Telemetry messages belong to the
  telemetry spec and its own T3 packet (M7).
- **Privacy notice.** It ships before the first invite, so it is part of go-live (M2) `[A]`: the review may change
  what is stored. If telemetry ships first, the notice covers it.
- **Games' shared requirements.** REQ-GAMES-010 (a daily counts days), REQ-GAMES-011 (personal bests on the device) and
  REQ-GAMES-012 (asset licences) are checked in each game's packet; the conformance gate REQ-GAMES-005 applies to every
  game.

## Delivered by M0

No packet below redoes these:

- Play: REQ-PLAY-001, REQ-PLAY-004, REQ-PLAY-005, REQ-PLAY-006, REQ-PLAY-008.
- Identity: REQ-IDENTITY-002 to REQ-IDENTITY-004, REQ-IDENTITY-006 to REQ-IDENTITY-008 (M1 reworks REQ-IDENTITY-001
  and REQ-IDENTITY-009 for sign-in).
- Games: REQ-GAMES-004, REQ-GAMES-005, REQ-GAMES-006.
- Ops: REQ-OPS-001 to REQ-OPS-005, REQ-OPS-007.

The M0 Play hub works, but its shelf and copy are placeholders; `play-look` finishes REQ-PLAY-002, REQ-PLAY-003 and
REQ-PLAY-007 against the P3 spec.

## P3 specs (before the packets that need them)

`spec-play-look` is written first in M3, before `play-look`; `spec-telemetry` before M7. M1 and M2 need neither
(owner, 2026-12-19: the plan is accepted and Build starts with M1).

| Packet | Requirement IDs | Tier | Goal |
| --- | --- | --- | --- |
| `spec-play-look` | REQ-PLAY-009, REQ-PLAY-010 | T2 | Write the deferred spec in the packet: light/dark themes and WCAG AA contrast targets, the 16+ Vietnamese voice and copy strings, the shelf's cards with Play, the frame's one way back, and the iPhone install how-to. Names `packages/ui` tokens. |
| `spec-telemetry` | REQ-PLAY-011, REQ-GAMES-013 | T3 | Write the deferred spec and its ADR: what errors and frame times a game reports, contract messages, first-party storage and retention, the last batch the player sees, and the privacy-notice update. Owner decides before Build. |

## Milestones and packets

Packets that change the lockfile run one at a time. Each packet is written before its worktree starts; T3 packets wait
for the owner's decision.

### M1 — Sign-in with Google

Requirements: REQ-IDENTITY-001, REQ-IDENTITY-009, REQ-IDENTITY-011, REQ-IDENTITY-012; drops REQ-IDENTITY-005 and
REQ-IDENTITY-010 ([ADR-0012](../../decisions/0012-sign-in-with-google.md)).

| Packet | Tier | Depends on | Goal | Main paths |
| --- | --- | --- | --- | --- |
| [`identity-oidc`](packets/identity-oidc.md) | T3 (decided by ADR-0012) | — | Sign-in through one OIDC provider with `openid-client`; invites create profiles on first sign-in; sign-out; link codes and recovery removed; the hub's entry flow; the mock provider in Compose, the E2E harness and the cluster check; chart values and Secret key. | `docs/architecture/identity.md`, `apps/api`, `apps/play`, `packages/api-client`, `deploy/`, docs |

**Done when:** `pnpm verify`, `pnpm e2e` and `pnpm cluster` pass with the mock provider; the owner has signed in
locally through `pnpm dev` with the mock; a `reviewer` at effort high has read the change (ADR-0004 guardrail 3).

### M2 — Go-live: clean prod (on hold)

**On hold until the owner decides** (2026-12-27). No packet waits for it. Before it starts, the runbook is read again
against `main`: the chart version, `knownGames`, and the two draft infra pull requests, written on 2026-12-19.

Requirements: REQ-OPS-001 to REQ-OPS-005 in prod. The owner's words of 2026-12-19 are in the [log](log.md).

| Packet | Tier | Depends on | Goal | Main paths |
| --- | --- | --- | --- | --- |
| [`prod-cutover`](packets/prod-cutover.md) | T3 (decided by the owner, 2026-12-19) | M1 | A runbook the owner follows: remove v1 entirely (Argo CD application, namespace, database and role, secrets, DNS, images); register the Google OAuth client; install the rebuild fresh from a release; smoke test; the K5c O10 measurement on a real iPhone. The master opens the infra repository's pull request; the owner merges it. | `docs/ops/`, `deploy/helm/toheplay/README.md`, `vinetic-spaces/infra` (a pull request) |
| `game-versions` | T2 | — | A game whose build changed has a new version (contract §2): checked, not remembered. Thủ Thành stayed at 0.4.0 through eleven merges, found on 2026-12-31; harmless while nothing is deployed. How, is open: a check against the last release, or a version the release gives `[A]`. | `scripts/`, `games/*/game.json`, `deploy/` |
| `privacy-notice` | T2 | — | Short notice listing what is stored and claiming only what code and delivery prove; live on the players' host before the first invite (REQ-OPS-006). | `apps/site`, `apps/play`, docs |

**Done when:** the smoke test passes against prod; the owner signed in with Google in prod with an invite made by
`kubectl exec -it`; nothing of v1 is left in the cluster, the database, Infisical or DNS; the iPhone measurement is
recorded in the [log](log.md); the privacy notice is live; the owner sends the first invite, and its date is in the log.

### M3 — Contract additions, Play look and the kit

Requirements: REQ-GAMES-007, REQ-GAMES-008, REQ-GAMES-009, REQ-PLAY-002, REQ-PLAY-003, REQ-PLAY-007, REQ-PLAY-009,
REQ-PLAY-010; P1 §5.4 orientation.

| Packet | Requirement IDs | Tier | Depends on | Goal | Main paths |
| --- | --- | --- | --- | --- | --- |
| `research-port` | — (de-risks REQ-GAMES-001, 002, 003) | T3 | — | Read v1 `games/merge-block` and `games/tap-merge`; measure Phaser 4 bundle and frame weight on the reference weak phone; report a recommendation; owner decides whether Phaser 4 enters the catalog (ADR if needed). | `docs/research/`, throwaway spike |
| `contract-theme-settings` | REQ-GAMES-007, REQ-GAMES-008; P1 §5.4 | T3 | — | ADR and Game Contract update: the hub sends the theme at `init` and on change, sends setting changes during play, and a game declares its orientation; two optional manifest fields, `cover` and `hook`, for the shelf's cards (Q-027); schemas, SDK, hub, fake hub and conformance. | `docs/decisions/`, `docs/architecture/contracts/`, `packages/contract`, `packages/game-sdk`, `packages/game-kit`, `apps/play` |
| `play-look` | REQ-PLAY-002, REQ-PLAY-003, REQ-PLAY-007, REQ-PLAY-009, REQ-PLAY-010 | T2 | `spec-play-look` | Implement the spec: `packages/ui` tokens and light/dark themes with WCAG AA contrast, final Vietnamese copy, shelf cards with Play, one way back, the iPhone install how-to; finish the site copy it touches. | `packages/ui`, `apps/play`, `apps/site`, docs |
| `game-ui` | REQ-GAMES-009 | T2 | `contract-theme-settings`, `play-look` | New `packages/game-ui`: HUD, synthesized sound and haptics for games, using the shared values, and a small canvas kit for the board games (frame loop, tweens, texture cache, pointer to cell, particle burst, shake; no Phaser, Q-026); tests. | `packages/game-ui`, docs |

**Done when:** `pnpm verify` passes; the contract docs, schemas, SDK and fake hub agree; a contrast check covers the
theme tokens; the Play look matches the spec; the research report and the owner's Phaser 4 decision are recorded.

### M4 — Ghép Khối (`merge-block`), set aside

Not ported now (owner, 2026-12-27: "ta chi port game chạm ghép thôi nhé"). REQ-GAMES-001 moves to LATER `[A]`. Its rules
are read and measured in [the port research](../../research/2026-12-19-v1-port.md), so it can come back after M8.

### M5 — The local loop and Chạm Ghép

Requirements: REQ-GAMES-002; REQ-GAMES-010, REQ-GAMES-011, REQ-GAMES-012; REQ-GAMES-005 (gate); uses REQ-GAMES-007,
REQ-GAMES-008, REQ-GAMES-009.

| Packet | Tier | Depends on | Goal | Main paths |
| --- | --- | --- | --- | --- |
| [`local-loop`](packets/local-loop.md) | T2 | — | One command gives an agent a throwaway stack with a signed-in player, pictures of every screen, and tests that do not fail because the machine is busy. | `apps/play/e2e`, `scripts/`, `packages/game-kit`, `docs/guides/development.md` |
| [`tap-merge`](packets/tap-merge.md) | T2 | `local-loop` | The rules and Vô Tận, on the canvas kit: the first real game on the shelf. | `games/tap-merge/`, `docs/product/games/`, docs |
| [`tap-merge-modes`](packets/tap-merge-modes.md) | T2 | `tap-merge` | Hành Trình, Mỗi Ngày and Sổ Tay Khối, so the port is whole. | `games/tap-merge/`, `docs/product/games/` |

**Done when:**

- `docs/product/games/tap-merge.md` is written, and the game does what it says in its three modes.
- `pnpm conformance` passes the game in Chromium and WebKit; `pnpm verify` and `pnpm e2e` pass; CI is green.
- It plays from `/play` with offline saves and sync; its JavaScript and its save are measured and logged.
- An agent has run the whole loop of [local-loop](packets/local-loop.md) on it, and the owner has played it locally.

### M6 — Lấp Ô (`fill-blocks`), set aside

As M4: REQ-GAMES-003 moves to LATER `[A]` (owner, 2026-12-27).

### M8 — Platform review

After the port (owner, 2026-12-27). It reads the platform as a whole, with 20 and more games in mind, and changes what
does not hold. Everything runs on the local stack. Research first, then the owner decides, then building.

| Packet | Tier | Depends on | Goal |
| --- | --- | --- | --- |
| `research-ux-20-games` | T2 (R2) | M5 | How today's game portals, launchers and app shelves let people find, start, resume and come back to one game among many, on a phone. How our entry, shelf, game bar, in-game menu and profile hold at 1, 5, 20 and 50 games, with stand-in games on the local stack. Two or three flows, drawn as screens; the owner picks one. |
| `research-client-stacks` | T3 (R3) | M5 | What the platform needs to host games on different client stacks (DOM, canvas, a JavaScript engine, WebGL, WebAssembly) behind one contract: the CSP, size and load budgets, saves, offline, the kit, and what conformance costs per game. One throwaway game per kind of stack. |
| `review-architecture` | T3 | M5 | The whole system against 20 and more games: the contract, the hub, the games host, the API's modules, the data model, build and test time per game, and the agent's loop. Findings ranked, each keep, change or drop, with its cost. |
| `platform-decisions` | T3 | the three above | The ADRs the owner accepts. One is the target itself: the vision quotes v1's "a handful of small games", and 20 and more is a new aim (a change to the vision needs an ADR, ADR-0001). |

Decided on 2026-12-28 ([ADR-0014](../../decisions/0014-a-frame-for-many-games.md)). The build packets, in order:

| Packet | Tier | Depends on | Goal |
| --- | --- | --- | --- |
| [`easy-to-extend`](packets/easy-to-extend.md) | T2 | — | REQ-GAMES-017. A weaker agent adds a game, an island, an enemy or a tower, cheaply: nothing named by hand, `pnpm new-game`, commands that say what is missing, short recipes, lanes. Was `game-frame`; asked for by the owner on 2027-01-01. |
| [`uat-stack`](packets/uat-stack.md) | T3 (decided) | — | What is merged, on a Docker stack that stays, as prod would run it ([ADR-0020](../../decisions/0020-uat-and-dev-on-this-machine.md)); with it the one list of games of `game-frame`. |
| [`uat-public`](packets/uat-public.md) | T3 (decided) | `uat-stack` | `uat` on the internet at `toheplay.io.vn`, with prod's Google client and secrets ([ADR-0021](../../decisions/0021-uat-at-the-main-domain.md)). |
| [`dev-form`](packets/dev-form.md) | T3 (decided) | — | A change seen in seconds in the real hub, a tool with which an agent plays there and on `uat`, scenes to begin at, a quick check. |
| `game-delivery` | T2 | — | The SDK keeps `pause` and `settings` until the game listens; the games host compresses; a pull request runs conformance only for the games it can change, `main` for all. |
| `hub-stage` | T3 for the manifest (decided) | — | The hub's new look ([Q-031](../../questions.md#q-031-which-look-does-the-hub-take)) and the first part of flow A: the last game on the stage, the others as tiles; `poster` and `logo` in the manifest; the look's standard as a test. |
| `shelf-continue` | T3 for the manifest (decided) | `easy-to-extend`, `hub-stage` | The rest of flow A: filters from 12 games and a search from 20; a kind in the manifest; pictures from the hub, so the shelf keeps them offline. |
| `game-ui-frame` | T2 | — | The sheet, end card, stars, level grid and calendar of Chạm Ghép move into `game-ui`, as behaviour a game can dress in its own look (REQ-GAMES-020); the hub's bar around a game stays neutral. |
| `daily-stamp` | T2 | — | Chạm Ghép stamps a day at its first star (owner, 2026-12-28, "đè xuất ổn nha"). |

**Done when:** the owner has accepted one flow and the ADRs; the build packets are merged; the shelf holds 20 stand-in
games on the local stack; Chạm Ghép runs on the new flow; a game on a second client stack passes conformance;
`pnpm verify`, `pnpm conformance` and `pnpm e2e` pass.

### M9 — The tower defense, alone

Requirements: REQ-GAMES-018, REQ-GAMES-020 to REQ-GAMES-023, REQ-GAMES-025 to REQ-GAMES-030. The whole game is in [its
page](../../product/games/hex-defense.md), how it is built in [its architecture](../../architecture/hex-defense.md), and
what was tried in the [deep dive](../../research/2026-12-28-hex-defense-deep-dive.md), the [round on large maps and
co-op](../../research/2026-12-28-large-maps-and-co-op.md), the [round on borders, levels and
bosses](../../research/2026-12-28-borders-campaign-and-bosses.md), the [round on acting and last
forms](../../research/2026-12-29-acting-on-a-cell-and-last-forms.md) and the [round on numbers, settings and
growth](../../research/2026-12-29-numbers-settings-and-growth.md).

| Packet | Tier | Depends on | Goal |
| --- | --- | --- | --- |
| [`td-slice`](packets/td-slice.md) | T3 for Three.js (decided) | — | The engine on hexagons, and one map to play from start to end: does it run, on the owner's phone too. |
| `td-look` | T2 | `td-slice` | The picture, lamps in every hour (day, dusk, night): colours and light, land and water, models of towers and enemies, all instanced, seen at 52°. Built; the frame rate on the owner's phone is still to be measured. |

The owner answered [Q-034 to
Q-048](../../questions.md#q-034-what-do-we-refactor-before-growing-and-which-packages-come-in) on 2026-12-28, and on
2026-12-29 made Q-049 to Q-054 settings and said that with numbers and a meter the MVP has enough. The same day they
settled Q-055 to Q-059 and ADR-0016 and ADR-0017 as proposed, and asked that the MVP be solid rather than quick.
**Building may start.** In this order `[A]`:

| Packet | Tier | Depends on | Goal |
| --- | --- | --- | --- |
| *1. The ground* | | | *Nothing new to see; the first level plays as before, step for step.* |
| [`td-levels`](packets/td-levels.md) | T2 | Q-034, Q-042 | A level is one file, a [pack](../../architecture/packs-and-studio.md#2-a-pack) with its checks and its name by content: land, roads that join or split, waves, gold, lives, towers. The save names its rules. The same games in Node, Chromium and WebKit on every pull request. |
| [`td-sketch`](packets/td-sketch.md) | T2 | `td-levels` | The tool that turns a sketch, as data, into the cells of a level: a clean coast, rivers and roads that join, bridges, heights, woods; or says what is wrong and where. The same on every machine. The sixteen lands of the trial as sketches, for `td-content`. |
| [`td-parts`](packets/td-parts.md) | T2 | `td-levels` | One look for each tower and enemy, required by its type; a scene that can go away; the flow, the panels and the clock apart; the check of the borders. |
| [`td-settings`](packets/td-settings.md) | T2 | `td-parts` | One list of a player's settings, for all maps or one, and the drawer: the picture, and time that slows while one reads. Each later packet adds its lines; those of the map come with `td-forms`. |
| *2. The world* | | | *The whole 3D land, at any size, and a camera that goes anywhere in it.* |
| [`td-world`](packets/td-world.md) | T3 for its build packages (Q-036) | `td-parts`, `td-sketch` | Land, water, woods, houses and towers from the packs, baked near and far, with their credits; merged squares, one picture of colours for hour, season and player, kept shadows; the script that measures a picture. |
| [`td-camera`](packets/td-camera.md) | T2 | `td-world`, Q-043 | One finger, two fingers, wheel and keys; from afar a tap travels; the small map, the arrows, the buttons; the chosen block rises and lights up; a tower's reach shown on the ground as it is, since a flat ring misleads by up to a cell on high land. |
| *Stop* | | | *The owner opens the island, the valley and one land for friends on a real phone. Pictures a second go in the log, and settle how large a map may be. The valley is done (2026-12-30: 60, for 20 minutes); a land for friends follows with `td-coop`.* |
| *3. Three levels worth playing* | | | *Levels 1 to 3, whole: picture, sound, screens.* |
| [`td-balance`](packets/td-balance.md) | T2 | `td-levels` | The lab and its targets; the machine that finds each level's strength; new numbers, so that cannons alone no longer win; cannons that break ice. |
| [`td-art`](packets/td-art.md) | T2 | `td-world` | Monsters from the packs in our light, and how they walk and fall; loading them with their level. |
| [`game-sound`](packets/game-sound.md) | T2 | — | `game-ui` plays recorded sounds and loops, with a volume for each group and a limit on voices. |
| [`td-feel`](packets/td-feel.md) | T2 | `td-art`, `game-sound` | Recoil, hits, falls, building; ice on a slowed enemy; sound; the simpler picture for weak phones, and the pictures a second of the last wave. |
| [`whole-screen`](packets/whole-screen.md) | T3 for the contract (ADR-0018) | — | A game may ask for the whole screen: the hub's bar goes once it is ready, the game says when the player leaves and when the sound goes off; "back" goes through the hub, which shows its bar when a game does not answer. The ADR first. |
| [`td-hud`](packets/td-hud.md) | T2 (Q-061 to Q-069) | `td-camera`, `whole-screen` | The kit the HUD is drawn with, over real buttons, built only when something changes; lives, gold, waves, pause and speed in it; what is not needed at once is loaded later. `td-act` and `td-screens` then draw with it. |
| [`td-act`](packets/td-act.md) | T2 | `td-camera`, `td-settings`, `td-hud` | Acting on a chosen cell: its buttons, the card that says what one gets, the one panel for every choice to come; time that slows while one reads; pictures of the towers from their models. |
| [`td-apart`](packets/td-apart.md) | T2 | `td-feel` | Nothing new to see: the flow in parts of their own, so that several can build at once; room again before the first picture. |
| [`td-numbers`](packets/td-numbers.md) | T2 | `td-settings`, `td-act`, `td-apart` | Damage on enemies, tallies in the state, the meter for towers and players, the charts of the result. |
| [`td-screens`](packets/td-screens.md) | T2 | `td-act`, `td-apart` | Choosing a level; the coming wave, where a touched picture tells the enemy's name and what stops it; the result; the player's own pause; every key; the small map's place beside the buttons; level 1 teaches by doing, with the buttons of `td-act`. |
| [`td-light`](packets/td-light.md) | T2 (Q-035) | `td-numbers`, `td-world` | The rule of light, the picture of lamplight, the lamp, level 3. |
| [`td-studio`](packets/td-studio.md) | T2 (ADR-0016) | `td-levels`, `td-world`, `td-balance` | The Studio on the developer's machine: draw a level, let machines play it, write the file. Before the thirteen levels that follow. |
| *Stop* | | | *The owner plays the three levels on a real phone. Frame time goes in the log; the numbers of light are settled; so is whether a thumb hides what it acts on; the rest is ordered again. Done 2026-12-31: "trai nghiem tot, bat tay theo huong đó đi" (the experience is good, set to work in that direction). No figures came with it: frame time by night and the thumb stay open.* |
| *4. The whole game* | | | |
| [`on-demand`](packets/on-demand.md) | T3 for the contract (ADR-0019) | the stop | A game may name files that are fetched only when wanted; the music of Thủ Thành is the first. |
| [`td-bosses`](packets/td-bosses.md) | T2 | the stop, `td-art`, `td-light` | What a boss is, with the two of chapters 1 and 2: what they do, their models and signs, the warning, the red arrows; level 4, which closes chapter 1. The other three come with the levels that need them. |
| [`td-forms`](packets/td-forms.md) | T2 | `td-act`, `td-balance`, `td-bosses` | A last form for a tower at level 3, one of three, and whom it aims at: rules, looks, numbers from the lab; then every level's number again. |
| [`td-soft`](packets/td-soft.md) | T2 | `dev-form` | One soft world: the islands look like the lands they are, the title lives through day, night and seasons, one screen leads to the next without a cut, and waiting is shown. Asked for by the owner after playing on `uat`; beside `td-forms`. |
| [`td-content`](packets/td-content.md) | T2 | `td-bosses`, `td-forms`, Q-044 | The rest of chapters 1 and 2: hill, river, a road that splits, gorge with Đá Tảng; poison; three strengths. Lake and night are in the game since 2026-12-31, the horseshoe comes with `td-bosses`. |
| *Stop* | | | *The owner plays the first two chapters; what is liked and what is not shapes the next two.* |
| `td-content-2` | T2 | the stop | Chapters 3 and 4, eight levels: islands, bridges, harbour, wood, valley, hourglass, star; ghosts, snow; Song Sinh, Dạ Chúa, Vua Gai. |

**What is not known yet, and which packet must find out** `[A]`. None of it stops the ground (stage 1). A packet that
carries such a line begins with it, and if the answer is bad the plan changes before anything is built on it.

| Not known | Found out in | If it is bad |
| --- | --- | --- |
| Pictures a second on the owner's phone, on the largest land; warmth and battery after 20 minutes | `td-camera`, at the first stop: until the view moves, a large land is too small to play | far meshes sooner, then smaller lands; no level is drawn before |
| Whether Node, Chromium and WebKit play the same game, on every change | `td-levels` | nothing else goes on until they do |
| Whether the form of a pack holds for all twenty lands of the trial, joined and split roads and three players | `td-levels` | the form changes now, while no pack exists |
| Whether a person understands the card and the numbers without being told | the second stop | words and pictures before more content |
| Whether the machines' "ordinary player" is like a real one | the second stop | the targets move, not the towers |
| Whether a WebSocket comes back on a real iPhone after the screen was off | `rooms` | the second way of ADR-0015, point 9 |
| Rooms with the database writing, and more than 400 | `rooms` | the steps of ADR-0017 come sooner |
| How long iOS keeps levels fetched for offline play | `packs` | fetched again when the hub opens; built-in levels always play |

**Solid means, for every packet:** its page is written before its code; what is new has a test that fails without it; a
`reviewer` reads the change; the known games keep their fingerprints or change them on purpose, in the same commit; the
architecture page says what is true after it.

**What can be built at the same time** `[A]` (owner, 2026-12-31: several agents may, coordinated with care). Each lane
has folders of its own; [how they work side by side](../../guides/working-with-agents.md#side-by-side).

| Lane | Its folders | In order |
| --- | --- | --- |
| Flow | `client/` itself | `td-apart`, alone, before the others |
| Rules and numbers | `rules`, `content`, `bots`, `client/scene`; files of its own in `client/hud` and `client/ui` | `td-numbers`, then `td-light` |
| Screens | `client/hud`, `client/ui`, `client/` itself | `td-screens` |
| Making | `studio` | `td-studio`, beside all others |
| Platform (from stage 4) | `packages`; of the game only its manifest and its build | `on-demand`, beside `td-bosses` |

`td-numbers` and `td-screens` meet at the result: the first gives the figures and their picture, the second the screen
they stand on. In `hud/what.ts`, `hud/paint.ts` and `client/showing.ts` each adds its own lines and moves none; words
of a new part go into a file of their own, as `ui/settings-words.ts`. The ground, the world, `td-bosses` and
`td-forms` go one after the other: each changes what the others stand on.

**Done when:** the owner has played it on a phone and says it is fun; it passes conformance; its frame time there is in
the log.

### M10 — Co-op (after M9)

Requirements: REQ-GAMES-019, REQ-GAMES-023, REQ-GAMES-024. The rules are settled in Q-033, Q-039 and Q-040, the rooms in
[ADR-0015](../../decisions/0015-rooms-that-only-order.md), and three players at most in
[Q-037](../../questions.md#q-037-two-to-three-players-or-up-to-four); missing friends, gold, bosses and strengths in
Q-045 to Q-047.

| Packet | Tier | Depends on | Goal |
| --- | --- | --- | --- |
| `rooms` | T3 | ADR-0015 | The contract's `room`, the hub's connection, the API's `rooms` module, coming in by a link or a code; proven with the technical game `hello`, two seats and a simulated bad network. |
| `td-coop` | T2 | `rooms`, `td-bosses`, Q-043, Q-045 to Q-047 | One large land for three, with borders, flags and the bosses' road; missing friends; shared gold; the screens for playing together; the network lab; three strengths. Then the other two lands. |
| `td-long` | T2 | `td-coop`, Q-048 | What brings one back, alone and together: endless, challenges, achievements. |
| `packs` | T3 for the contract (ADR-0016) | `td-studio`, `rooms` | Levels from the server: the contract's `packs`, the API's module, the role `maker`, the Studio opened from the hub, keeping for offline play, going back to an older pack. |

### M7 — Error and frame-time telemetry

Requirements: REQ-PLAY-011, REQ-GAMES-013; updates REQ-OPS-006.

| Packet | Tier | Depends on | Goal | Main paths |
| --- | --- | --- | --- | --- |
| `telemetry` | T3 | `spec-telemetry`, M8 | Implement the accepted spec: contract messages, game and hub reporting, first-party storage and retention in a `telemetry` API module (`tohe_telemetry`), the player-visible last batch, and the privacy-notice update before it ships. | `docs/architecture/`, `packages/contract`, `packages/game-sdk`, `packages/game-ui`, `apps/api`, `apps/play`, `apps/site` |

**Done when:** the spec's tests pass; no raw telemetry leaves the first-party origin; retention works; the player can
see the last batch; the privacy notice names what is stored; `pnpm verify`, conformance and e2e pass.

## After MVP

Not planned here; the tiers stay in the [P1 plan](../p1-product-reframe/plan.md#tiers). NEXT: passkeys
(REQ-IDENTITY-010), rooms with Tiến Lên, boards and ranked runs (REQ-GAMES-014, REQ-GAMES-015), share links
(REQ-GAMES-016), English, the new-game guide. LATER: Ghép Khối and Lấp Ô
(M4, M6), Studio and console (Q-016), Vân Du Ký and Vườn Rau. Q-005, Q-010, Q-016 and Q-020 stay open deliberately, each with its reopen trigger in [questions.md](../../questions.md).

## Done when

- **P3:** this plan, the two P3 specs and the roadmap's milestones are accepted (the plan and ADR-0012 by the owner,
  2026-12-19); each T3 gate has the owner's recorded
  decision before its packet is written.
- **MVP:** M5, M8 and M7 are done on the local stack: Chạm Ghép is whole, the review's decisions are built, telemetry
  works, and every MVP requirement passes its tests except those only prod can prove, which wait for M2.
- **The tower defense in the MVP** `[A]`, open in
  [Q-059](../../questions.md#q-059-where-is-the-line-of-the-mvp-and-in-which-order)): first M9 whole, then M10. What is
  asked for from 2026-12-29 on goes to a list for later, unless the owner says it replaces something.
- **Live:** M2 is done, and the date of the first invite is in the log.

## Log

See [log.md](log.md).

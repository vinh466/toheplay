---
id: REQ-GAMES
title: Games
status: draft
date: 2026-12-14
sources:
  - archive/v1/tohe-PRD.md §9, §10, §11, §18, §19
  - docs/questions.md
  - docs/plans/p1-product-reframe/plan.md
---

# Games

Which games ship and what the platform gives them. Tiers come from
[the P1 triage](../../plans/p1-product-reframe/plan.md#the-games). One line each: tier, where the detail lives,
source. Each contract addition is named here, not designed: it is a contract change (T3), designed with the port of
the game that needs it. `[A]`: the master's call, 2026-12-14.

### REQ-GAMES-001: Ghép Khối (`merge-block`) plays on the Game Contract

LATER `[A]` · game spec written with its port · v1 PRD §18; Q-007, changed by the owner, 2026-12-27

### REQ-GAMES-002: Tap Merge (`tap-merge`) plays on the Game Contract

MVP · game spec written with its port · v1 PRD §18; Q-007; owner, 2026-12-14 and 2026-12-27

### REQ-GAMES-003: Lấp Ô (`fill-blocks`) plays on the Game Contract

LATER `[A]` · game spec written with its port · v1 PRD §18; Q-007, changed by the owner, 2026-12-27

### REQ-GAMES-004: `hello` stays the technical reference

MVP · [hello](../games/hello.md) · Q-007

### REQ-GAMES-005: A game is served only if it passes the conformance kit

MVP · [Game Contract §11](../../architecture/contracts/game-contract.md#11-a-game-must-and-must-not-protocol-1) ·
v1 PRD §10.4

### REQ-GAMES-006: Games are first-party only

MVP · [Q-010](../../questions.md#q-010-will-third-parties-build-games) · ADR-0002

### REQ-GAMES-007: Contract addition: the hub tells a game the theme, and when it changes

MVP, first invite · [ADR-0013](../../decisions/0013-theme-settings-orientation.md), [Game Contract §4.3](../../architecture/contracts/game-contract.md#43-hub--game) · both games use it (P1 plan, the games)

### REQ-GAMES-008: Contract addition: the hub tells a game when a setting changes during play

MVP, first invite · [ADR-0013](../../decisions/0013-theme-settings-orientation.md), [Game Contract §4.3](../../architecture/contracts/game-contract.md#43-hub--game) · both games use it (P1 plan, the games)

### REQ-GAMES-009: The kit pieces both games use: HUD, synthesized sound, haptics

MVP, first invite · `packages/game-ui` ([packet game-ui](../../plans/p3-mvp/packets/game-ui.md)), with the canvas kit that replaces Phaser ([Q-026](../../questions.md#q-026-does-phaser-4-enter-the-catalog-for-the-ports)) · v1 PRD §10.6

### REQ-GAMES-010: A daily counts days played, never consecutive days

MVP · [Q-002](../../questions.md#q-002-are-daily-streaks-allowed) · vision principle 3

### REQ-GAMES-011: Personal bests stay on the device, inside each game

MVP `[A]` · the game's own saves · v1 PRD §9

### REQ-GAMES-012: A game names the licence of each third-party asset, from v1's allowed list

MVP `[A]` · the game's folder · v1 PRD §11

### REQ-GAMES-013: Contract addition: a game reports errors and frame times to the hub

MVP, not needed for the first invite · not designed · REQ-PLAY-011; v1 PRD §14

### REQ-GAMES-014: Contract addition: scores and runs

NEXT, with boards · not designed · v1 PRD §9, §10.3

### REQ-GAMES-015: Contract addition: ranked runs replayed on the server

NEXT, with boards · not designed · v1 PRD §9; ADR-0002 rule 4

### REQ-GAMES-016: Contract addition: share links from a game

NEXT `[A]` · not designed · v1 PRD §7

### REQ-GAMES-017: A game is built from its folder alone, and adding one touches no file outside it

MVP · [ADR-0014](../../decisions/0014-a-frame-for-many-games.md), decision 4 · owner, 2026-12-28

### REQ-GAMES-018: A tower defense in 3D, played alone

MVP `[A]` · [the research](../../research/2026-12-28-tower-defense.md); game spec written with its first packet · owner, 2026-12-28

### REQ-GAMES-020: A game's look is its own; the hub imposes none

MVP · the hub is one space and each game decides its own: letters, colours, menus and picture. The platform shares behaviour (the
way back, sound, theme, touch sizes, contrast), not a style `[A]` · owner, 2026-12-28 ([log](../../plans/p3-mvp/log.md))

### REQ-GAMES-021: The tower defense has maps of many shapes and sizes, and a camera each player moves

MVP · islands, valleys, rivers, hills, larger than the screen; drag and zoom; in co-op each player looks where they want · [the trial](../../research/2026-12-28-large-maps-and-co-op.md), sizes and order in [Q-041](../../questions.md#q-041-which-maps-come-first-and-how-large) · owner, 2026-12-28

### REQ-GAMES-022: The tower defense alone is a road of many levels, each a land of its own, ever harder

MVP; challenges and endless NEXT · sixteen lands in four chapters, a boss at the end of each, three strengths `[A]` ·
[the trial](../../research/2026-12-28-borders-campaign-and-bosses.md), how many come first in
[Q-044](../../questions.md#q-044-how-many-levels-alone-and-how-do-they-grow-harder) · owner, 2026-12-28

### REQ-GAMES-023: The chosen block lights up whole, and each player's land is known at a glance

MVP for the block, NEXT for the lands, with co-op ·
[Q-043](../../questions.md#q-043-how-are-borders-and-the-chosen-block-drawn) · owner, 2026-12-28

### REQ-GAMES-024: The tower defense has achievements

NEXT · for skill, getting on and helping, never for hours or days; on the device first `[A]` ·
[Q-048](../../questions.md#q-048-which-achievements-and-where-do-they-live) · owner, 2026-12-28

### REQ-GAMES-025: Choosing a cell of the tower defense shows what one can do there, and an action can open a panel of options

MVP `[A]` · where the actions stand and how one acts are settings of the player
([Q-049](../../questions.md#q-049-where-do-the-actions-of-a-chosen-cell-stand),
[Q-050](../../questions.md#q-050-how-does-one-act)) · [the game's page](../games/hex-defense.md#acting-on-a-cell), [the
trial](../../research/2026-12-29-acting-on-a-cell-and-last-forms.md) · owner, 2026-12-28

### REQ-GAMES-026: A tower of the tower defense says what it does, so that a player understands it before paying

MVP `[A]` · how is a setting of the player
([Q-051](../../questions.md#q-051-how-does-a-tower-say-what-it-does)) · [the game's
page](../games/hex-defense.md#acting-on-a-cell), [the
trial](../../research/2026-12-29-acting-on-a-cell-and-last-forms.md#3-what-a-tower-says) · owner, 2026-12-28

### REQ-GAMES-027: At its highest level a tower takes a last form, one chosen from several

MVP `[A]` · how many and how many of each are set by the map:
[Q-052](../../questions.md#q-052-does-a-tower-end-in-a-last-form-chosen-from-several) and
[Q-053](../../questions.md#q-053-how-many-towers-may-take-the-same-last-form); a choice of aim beside them in
[Q-054](../../questions.md#q-054-may-a-player-say-whom-a-tower-aims-at) · [the game's
page](../games/hex-defense.md#last-forms) · owner, 2026-12-28

### REQ-GAMES-028: What the owner left to choose is a setting, by player and by map

MVP `[A]` · a player's for all maps or for one; the game's by the map, which says what may be chosen · no lamps under
other rules ([Q-055](../../questions.md#q-055-does-a-game-with-other-rules-than-the-maps-give-lamps)) · [the game's
page](../games/hex-defense.md#settings), [the trial](../../research/2026-12-29-numbers-settings-and-growth.md) · owner,
2026-12-29

### REQ-GAMES-029: The tower defense shows damage on enemies, and what towers and players deal a second

MVP `[A]` · can be switched off, and is less by itself on a weak device · at first added up and small
([Q-056](../../questions.md#q-056-how-much-of-the-numbers-does-one-see-before-touching-a-setting)) · [the game's
page](../games/hex-defense.md#numbers-and-the-meter), [the
trial](../../research/2026-12-29-numbers-settings-and-growth.md#2-numbers-over-enemies) · owner, 2026-12-29

### REQ-GAMES-030: A level is made in a Studio, tried by machines, and played without a new version of the game

MVP · a Studio on the developer's machine first, levels from the server as the last step
([Q-057](../../questions.md#q-057-does-the-mvp-bring-a-studio-and-for-whom)) ·
[ADR-0016](../../decisions/0016-levels-as-packs-and-a-studio.md) · [the
design](../../architecture/packs-and-studio.md) · owner, 2026-12-29

### REQ-GAMES-031: The tower defense holds the whole screen, and its HUD is its own from the way in to the way out

MVP `[A]` · one look for title, levels, play, pause, result and leaving · how is settled
([Q-060](../../questions.md#q-060-who-holds-the-screen-while-a-game-is-played) to
[Q-065](../../questions.md#q-065-what-does-the-pause-look-like)) · [the
design](../../research/2026-12-30-a-hud-of-its-own.md) · owner, 2026-12-30

### REQ-GAMES-019: The tower defense in co-op, for 2 and 3 players

NEXT · large fixed lands made for three, a land with two gates for each and a common one around the keep; whoever is
missing, their land is common ([Q-045](../../questions.md#q-045-what-becomes-of-the-land-of-a-friend-who-is-missing));
each player's own towers and gold, up to 3 guest towers in each friend's land, 20 shared lives for each player
([Q-033](../../questions.md#q-033-by-which-rules-do-two-or-three-hold-the-keep-together)); several bosses, finite or
endless, and a difficulty that asks for skill and for helping one another
([Q-047](../../questions.md#q-047-how-long-and-how-hard-is-a-game-with-friends)); one weak player may lose the game for
all · [ADR-0015](../../decisions/0015-rooms-that-only-order.md) ·
[ADR-0014](../../decisions/0014-a-frame-for-many-games.md), decision 7 · owner, 2026-12-28

### REQ-GAMES-032: A game's name is English, the same in both languages

MVP · [Game Contract §3](../../architecture/contracts/game-contract.md) (`title`) · owner, 2027-01-02: "tên game sẽ cố định tiếng
anh luôn, phần ngôn ngữ game tiêng việt chỉ là optinal chỉ bật khi user bật thôi"

### REQ-GAMES-033: A game brings its own loading and its own main menu; the hub only opens it

MVP · [Play hub: the whole screen](../../architecture/play.md#a-session) · owner, 2027-01-02: "giờ game sẽ phải tự xây main menu,
hub mở game là loading -> mainmenu"

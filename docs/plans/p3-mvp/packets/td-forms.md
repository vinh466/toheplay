# Packet td-forms: one last form for a tower, and whom it aims at

- **Milestone:** M9 of the [P3 plan](../plan.md); REQ-GAMES-027.
- **Tier:** T2. The owner made [Q-052](../../../questions.md#q-052-does-a-tower-end-in-a-last-form-chosen-from-several),
  [Q-053](../../../questions.md#q-053-how-many-towers-may-take-the-same-last-form) and
  [Q-054](../../../questions.md#q-054-may-a-player-say-whom-a-tower-aims-at). rules that a map sets (2026-12-29); the
  base is the first option of each.
- **Worker:** a builder for each half, read by the master and by a reader with fresh eyes `[A]`.
- **Two halves, a pull request each** `[A]`: first the rules, the numbers, the bots and the lab, with no level opening
  forms, so every known game stays the same; then the looks, the HUD and the film. The first script is full (219.4 of
  220 kB), so the first half begins by making room in it.
- **Depends on:** `td-settings` (the list and the drawer), `td-act` (the panel and the trial table), `td-balance` (the
  lab and the new numbers of the towers), `td-bosses` (what some forms are for).
- **Asked:** the owner, 2026-12-28, in chat: "nâng cấp mở rộng thêm dạng ultimate nhìu dạng (chọn 1) khi đủ level"
  (upgrades that go on into "ultimate" forms, several, choose one, once the level is enough).

## Goal

At its third level a tower can become one of three, for good. Each is known from afar, each is worth its price
somewhere, and none is the answer to everything. A player may also say whom a tower aims at.

## Read first

[Last forms](../../../product/games/hex-defense.md#last-forms); [State, commands,
events](../../../architecture/hex-defense.md#3-state-commands-events); [the
note](../../../research/2026-12-29-acting-on-a-cell-and-last-forms.md#5-last-forms), with the numbers to start from.

## Decisions

| # | Point | Proposal `[A]` |
| --- | --- | --- |
| F1 | The rules | Two commands, `form` and `aim`. A form is a record in `content/`, with at most a few of nine small deeds; fire on the road is a list in the state. |
| F2 | Who may | The level says: none, two or three for each tower; each once for each player, or any number; whether an aim may be chosen; and which of these are open to whoever starts the game. These are the first settings of the game's own (`td-settings`, S5): each line of their [table of precedence](../../../architecture/hex-defense.md#14-settings-hits-and-tallies) is a test, and a locked one cannot be changed, by the drawer or by a changed save, and says why. |
| F3 | The numbers | From the lab, starting from the trial's. Then every level's number is found again. |
| F4 | The look | A foot, a head that turns, a height and a golden ring for each. Shape first, colour second. |
| F5 | The film | The trial table run for ever, between waves only, never among real enemies. |
| F6 | The aim | Nearest the keep, the strongest, nearest the tower, the last of the line. Who never opens it plays as before. |
| F7 | Which level brings them | 2.3, Đường tách đôi, now the game's fifth level: all nine, each once, and all three rules open to whoever starts the game. The master's choice after the lab; the owner may change it. Why is [below](#f7-why-the-road-that-splits). |
| F8 | Left out | Forms for lamp, poison and bell; changing a form; more than one. |

### F7: why the road that splits

Measured on the levels before it and on the thirteen lands of the trial (2027-01-01):

- **It is the only land where every form is worth something:** all nine were taken in every game of the good bot, and
  each let it hold 5.7 to 12.9% stronger enemies. Elsewhere two or three forms of a tower lie idle.
- **It is a new level.** On 1.2, 1.4 and 2.1 forms let the enemies be 3, 11 and 5 points stronger, so an old level would
  become another one, and its games under way be lost. This one stood at 43 with forms and without, with the trial's waves.
- **They come early enough to be played with:** the ordinary bot takes its first in wave 5 of ten, and one at least in 86
  games of a hundred. The weak bot takes one in 55, not in the 75 one would wish, and wins 30.
- **What it costs:** the level brings two new things, a road that splits and last forms, where the plan asks for one. A
  road that splits needs no lesson `[A]`: it is seen on the land.

**Its waves are its own from the sixth on** (master, 2027-01-01): with the trial's, bows alone won 64 of 100, nearly as
often as all kinds together (75), and there was nothing to choose. Each of three tries put more shells close together:

| Waves | Strength | All kinds | Bows alone | Cannons alone | Frost alone |
| --- | --- | --- | --- | --- | --- |
| Of the trial | 43 | 75 | 64 | 16 | 6 |
| 1: more shells and giants | 40 | 77 | 47 | 24 | 46 |
| 2: mostly shells | 39 | 73 | 23 | 38 | 46 |
| 3: shells close together, then runners | 39 | 79 | 30 | 32 | 46 |
| **3, with a card that knows both roads** | **40** | **77** | **18** | **26** | **46** |

- **Missed, and in the list of known ones** (`test/bots.test.ts`): frost alone wins 46 where 40 is the most; at "Khó",
  which no level has yet, the good bot wins 40 of 100 with cannons alone and 20 with frost alone. `td-content` searches
  this level again with its neighbours.
- **The card promised twice too much on an arm** until the review: its line went down one road, where a gate sends its
  enemies down all of its roads in turn. The bots choose by the card, so with the true one they play better here: at 39
  the ordinary one won 81. **40 was set by hand** `[A]`: the lab's own search looks at 50 games, stops at 39 again and
  would miss the wish of 70 by 11; of 300 games it wins 79 at 39, 76 at 40, 73 at 41.
- **No number of a tower or a form was changed for it:** those hold on seventeen lands.

The three levels of chapter 2 that belong before it come with
`td-content`; an island that was held or is being played stays open when they are put in.

## Paths you may change

- `games/hex-defense/rules/`, `games/hex-defense/content/` for the forms, and the levels' numbers the lab writes.
- `games/hex-defense/client/ui/` for two more lists and their words; `games/hex-defense/client/scene/` for the nine
  looks, the shots, the fire and the answer to a choice; the step that bakes the models.
- The lab of `td-balance`: bots that choose a form by the card, and at random. `games/hex-defense/test/`,
  `apps/play/e2e`.
- `docs/product/games/hex-defense.md`, `docs/architecture/hex-defense.md`, this packet, the plan's log.
- For F7: `content/levels/duong-tach.json`, `content/order.json`, and scenes of it in
  `apps/play/dev/scenes/hex-defense.ts`.

## Done when

- **Old games are the same:** where a level opens no forms, every known game ends with the fingerprint it had. With
  forms and aims the same orders give the same game in Node, Chromium and WebKit, and a save comes back as it was left.
- **Each form is worth its price:** in the lab the good bot holds 8 to 15% more health of the enemies with it alone than
  with none, the mean of all levels (in the trial 8 to 12%), and none of a tower's three leads alone on more than half
  of them (in the trial on four of sixteen at most).
- **The card tells no lies:** what a row promises is what the same tower does at that cell in the game, checked at a few
  known cells. That a bot choosing by the card beats one choosing blindly is *not* asked: in the trial it did not (1.2%,
  give or take 1.3). If the owner wants the place to decide more, each form is made weaker away from its home, and then
  it is asked.
- **Every level meets its targets** again, with forms.
- **The nine are told apart** in grey, at cells of 44 px, shown in the pull request.
- Conformance, `pnpm verify` and `pnpm e2e` pass; the script time of a picture with nine forms at work is in the log.

## Report

The final numbers and what the lab says of each form; the levels' new numbers; what was dropped, and which level should
bring the forms.

## As built: the first half (2027-01-01)

Rules, numbers, bots and lab. No level opens forms, nothing is drawn, and every known game ends as before. How it works
is in the [architecture](../../../architecture/hex-defense.md#3-state-commands-events), what the forms are worth in the
[balance table](../../../product/games/hex-defense.md#balance).

- **Room in the first script:** shaders of materials the game does not have are left out, 3.9 kB; with this half it is
  217.6 of 220 kB. Not measured: Three.js's code for headsets and for light from pictures.
- **Six forms reach the 8 to 15% asked for, the three of frost do not.** The measure is decided in wave 5 or 6, when a
  frost form has just come or not yet. Numbers that passed it would be far too strong later, so they stay.
- **Prices went down:** cannon from 240 to 200, frost from 200 to 160.
- **By the card is not shown to be better than blindly** (1.2%, give or take 5), as in the trial.
- **With forms the weak bot wins 40 of 100 instead of 10**, the ordinary one 76 instead of 67: every level that opens
  them needs its strength found again.
- **On one land, 3.2, forms of cannon and frost are hardly ever taken:** there the good bot has learnt to buy bows
  alone. The mean of those six may be half a point too low `[A]`.
- **No new version of the rules:** no game under way is dropped. `tools/known.ts` lets the numbers of forms change
  freely until a level opens them.
- **More than asked:** the Studio opens a level with `options` and keeps them.

For the second half: events carry `form`, a blow of a fire `isFire`; fires are drawn from `state.fires`, standing still
from `standsStill`, brittle ice from `foe.brittle`; the panel asks `formsFor`, `allowed` and `aimOf`; `client/play.ts`
still begins a game without what was chosen. Q-055, no lamps with other rules, is part of it. The second reader adds:

- **One good bot, not two:** only `tools/forms.ts` lets it practise when to finish a tower; `tools/balance.ts` and the
  Studio do not. To be the same before a level's strength is found with forms.
- **The panel shows the aim that holds:** a tower told "nearest to the keep" before it becomes Mắt Cú stays so, and the
  sentence of Mắt Cú then names that aim.
- **The card may promise too little for Nỏ Thần:** it watches the road as far as the tower reaches, not as far as the
  bolt flies; in the middle 0.97 of what the game does, at worst 0.76.
- **`test/shaders.test.ts` sees only `new …Material(`:** a `Sprite` or `Points` without a material of its own would pass
  it and stay unseen in the build.

## As built: the second half (2027-01-01)

- **What a player meets:** the fifth island, Đường tách đôi, with all nine forms, each once, and the choice of aim. A
  crown over a tower says that it can take one; the sheet shows each form at work before it is paid for. "Luật của ván"
  under Cài đặt lets one play without forms, with two of each three, or with any number of each; such a game gives no
  lamps and says so.
- **What it costs:** 1.3 kB of the first script (limit 220 kB); script for a picture at a sixth of the speed 14.5 ms
  with nine forms, 40 towers and 114 enemies (at most 30); 57 draws with nine forms and six kinds of enemy (at most 60).
  A boss on the busiest land with forms may pass 60: not counted, and `tools/measure.ts` has no forms, so CI would not
  see it. For `td-content`.
- **Missed** `[A]`: weak players take a form in 55 of 100 games, 75 were wished; the film shows the one tower without
  its neighbours; the panel comes after the first picture and says that it is loading if it is asked for sooner.
- **Left for `td-soft` or later:** the rules open from Cài đặt only, not yet from the island's plate; a free game that
  is won offers no next island.

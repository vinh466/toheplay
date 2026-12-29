# Packet td-balance: numbers that machines have tried

- **Milestone:** M9 of the [P3 plan](../plan.md), stage 3; REQ-GAMES-018, REQ-GAMES-022.
- **Tier:** T2. The targets are the master's `[A]`, in [the game's
  page](../../../product/games/hex-defense.md#balance).
- **Worker:** the master builds; a `reviewer` at effort high reads the change `[A]`.
- **Depends on:** `td-levels`; the sixteen lands come from `td-sketch`.
- **Asked:** the owner, 2026-12-30: "sau đó ta sẽ tiếp tục td-balance" (after that we go on with `td-balance`).

## Goal

One command plays every land with three kinds of player and says what is out of balance. It finds how strong a level's
enemies must be, instead of somebody guessing. With it the towers get numbers under which one kind alone no longer wins,
and cannons break ice, so two kinds are worth more together.

## Read first

[Balance](../../../product/games/hex-defense.md#balance) and
[Towers](../../../product/games/hex-defense.md#towers); [Grid, maps,
levels](../../../architecture/hex-defense.md#4-grid-maps-levels); what the trials found: [play and
balance](../../../research/2026-12-28-hex-defense-deep-dive.md#6-play-and-balance), [sixteen lands
alone](../../../research/2026-12-28-borders-campaign-and-bosses.md#3-sixteen-lands-alone).

## Decisions

| # | Point | Proposal `[A]` |
| --- | --- | --- |
| B1 | Where it lives | `games/hex-defense/bots/`, pure like the rules, so Node and a worker of the Studio run the same players. It may import rules and content; nothing a phone loads imports it. |
| B2 | One player, three skills | One way of judging a choice: how much harm it adds to the coming waves for its price, by the tables of `content/`. Good, ordinary and weak differ in how often they look, how far they misjudge, how many places they think of, and how much gold they let lie; only the good one sells a tower for a better one in its place, without which it lost where good places are few. The trial's had fixed plans, so its results came in steps of a third, and a new tower would have needed new plans. |
| B3 | Chance | From a seed, so a run can be repeated and a change compared on the same games. |
| B4 | One number for a level | `strength` in `play`: percent on the health of all its enemies, beside the health of each wave. The search turns this one number; a map's "Dễ" and "Khó" will turn it too *(td-content)*. |
| B5 | What a level wishes | How often the ordinary player should win, in `draft`: it is for its maker, and no game reads it. |
| B6 | The search | Halves the range of `strength` until the ordinary player wins as often as wished, on the same seeds throughout. |
| B7 | The bench | The sixteen lands of the trial with the trial's waves, in `test/`. They are no levels of the game: numbers that hold on one small island only would have to be found again with the second level. Bosses, lamps and last forms are not in it; their packets add them. |
| B8 | Cannons break ice | A cannon hurts an enemy slowed by frost 60% more, before armour is taken off. A number of the tower, not a special case in the step. |
| B9 | New numbers | From the lab, starting with the trial's: thicker armour, stronger brutes, faster runners. Then whatever keeps cannons from winning alone. |
| B10 | What stays | The first level keeps its land, its waves and its three towers until there is a second one to bring frost. |
| B11 | When it runs | By hand after a change of rules or content: `pnpm --filter @toheplay/game-hex-defense balance`. It writes what it found to a file with the version of the rules; a test on every commit fails when that file is older than the rules, and plays the game's own levels again, few games each. The whole bench is too long for every commit. |
| B12 | Left out | Bosses, light, poison, last forms, three strengths to choose from, a second level, sound and light for breaking ice (`td-feel`). |
| B13 | A cannonball falls where it was aimed | Added while tuning: until now it followed its enemy like an arrow, and nothing could escape it. Whoever is quick has left by the time it lands. |
| B14 | Frost cannot hold a runner | Added while tuning. Frost held everyone alike, so frost with cannons answered every enemy, and whoever built bows as well won less often. Half as long changed nothing; not at all gives every kind of tower its work. A number of the enemy (`hold`, percent), so that a boss may be held for a while. |
| B15 | What a target asks | Changed while tuning, each for a reason. *One kind alone:* no longer "never wins", for a good player can hold nearly twice what an ordinary one holds. Now: an ordinary player with one kind wins at most half as often as with all, and a good one with one kind never wins at "Khó". *Every kind earns its place:* no longer how many wins it is seen in, which says what a bot likes, but what is lost without it. *"Dễ"* is half the enemies' health, not 0.6: with 0.6 the weak player still lost half its games on lands with several gates. |
| B16 | A target that is missed | Stays in the list of the test with its level, and in the log with its reason. A new miss fails the test, and so does one that is gone and still in the list. |

## Paths you may change

`games/hex-defense/` (`bots/` new; `rules/`, `content/`, `test/`, `tools/`; of `client/` only the words of a tower),
`docs/product/games/hex-defense.md`, `docs/architecture/hex-defense.md`, `docs/architecture/packs-and-studio.md`, this
packet, the plan and its log.

## Done when

- **The targets of the page,** on the sixteen lands and the first level, each met or named in the log with its number:
  the good player always wins at "Vừa", the weak one 85 of 100 at "Dễ" but for the last chapter; one kind of tower alone
  never wins from the second land on; in the last chapter at most 40 of 100 wins are without a loss; every kind of tower
  earns its place.
- **The players are what they are called:** on every land good wins at least as often as ordinary, and ordinary as weak.
- **The same seed gives the same game;** another order of the workers changes nothing.
- **A cannon's hit on a slowed enemy** has a test, with armour, and one that shows a frost tower's own hit does not
  profit.
- `RULES` is raised, the known games are written down again, and a save from before loses its game with a line and keeps
  its settings.
- The whole bench runs in under two minutes on the developer's machine when nothing else does.
- `pnpm verify`, `pnpm conformance hex-defense` and the game's e2e pass.

## Report

The table of all lands before and after; which targets were missed and why; what machines cannot say; what `td-light`,
`td-bosses` and `td-content` must add to the bench.

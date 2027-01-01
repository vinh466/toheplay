# Recipe: a new island for Hex Defense

A level of the campaign, on a land that is drawn already. You change one file of data, `content/levels/<land>.json`, and
write no code. Paths here are from `games/hex-defense/`; `balance` and `island` stand for
`pnpm --filter @toheplay/game-hex-defense balance` and `… island`.

## 1. Before you begin

Read your level's row in [the table of levels](../../product/games/hex-defense.md#levels): its question, hour, season and
one new thing. **Stop and say so** when the row names an enemy that `content/units.ts` has not, or anything else the game
cannot do yet: that is the work of a stronger agent. Ready today: 3.2 `bon-cua`, 3.3 `cau-dai`, 4.1 `rung-ram`, 4.2
`thung-lung`.

## 2. Begin

```sh
island                                                    # names the lands that wait
island <land> --season <season> --hours <hours>           # as in the row; "dusk,night:3": night from the fourth wave on
```

It plays at once, at its place in the campaign, with waves that are the same on every land. Yours are still to come.

## 3. Shape the waves

In the level's file you change `waves` and `gold`, and nothing else. A wave has `groups`, each of one `enemy`, `count`,
`gap` (steps between two; 20 steps are a second), `after` (steps until it begins) and `gate`; `health`, and the `reward`
in gold. Look at `hem-nui.json` and `song-cau.json` first: waves with a character.

- The first is one kind, few, slowly. Every kind comes alone once before it comes mixed.
- Mild early, steep late: `health` about 90 for the first three, then a quarter to a third more from wave to wave. A peak
  in the middle makes the lab weaken everybody, and then one kind of tower is enough. The last wave is told of by those
  before it.
- Each tower is there for something: many close together for cannon and frost, shells for the cannon, runners for bows
  and frost, brutes for poison. Ask for two things in the same wave, and no one kind can do it alone.
- More than one gate: each has its own character. A light needs a crowd that comes by night.
- A boss closes the chapter's last level, and no other.

After each change, about a minute:

```sh
balance --quick                                           # the levels that changed; give or take 15 of 100
```

| It says | Then |
| --- | --- |
| cannon alone wins too often | longer gaps in the crowds, brutes farther apart, runners in every hard wave |
| frost alone wins too often | more runners, whom frost cannot hold, and brutes with them |
| bows alone win too often | more shells, larger crowds |
| a light is not missed | the hard waves come by night, and not in one dense file |
| without one kind nothing changes | no wave asks for it: give it one |
| over 20 minutes, or under 5 | fewer waves or shorter gaps; or the other way |

**An example that was tried:** on `cau-dai` by night the waves it began with were won by frost alone in 70 of 100 games
at "Khó". With six runners and more in most waves, and brutes, that was 0, but cannons alone had 50; with gaps of 8 to 22
in place of 4 to 14 that was 0 too, and every line was within its bounds. Three looks.

Strength is not yours to set: the lab finds it. Stop when every line is within its bounds, or after ten looks: then hand
over what is best, and say which line is still out.

## 4. Measure, look, check

```sh
balance --write                                           # once, in the background: 5 to 15 minutes, this level alone
node apps/play/dev/scenes/make.ts hex-defense <land>      # from the root: the island untouched, and its last wave
pnpm lab shots hex-defense-<land> hex-defense-<land>-dot-cuoi
pnpm check
```

- `MISSED` with your land's name: once more from 3. A miss that names no land, or another one, is not yours; say it.
- Open the pictures, three sizes by two themes: the whole land is there, nothing lies under the title or the buttons,
  the crowd of the last wave can be told apart, by night too.
- Then play two waves: `pnpm dev`, and `pnpm agent dev "scene hex-defense/<land>" see …`
  ([how](../development.md)).

## 5. Your lane, and handing over

Yours: the level's file, and what the commands wrote (`content/order.json`, `content/files.ts`, `test/balance.json`,
`test/known.json`, `scenes/`, a sketch that is gone). Nothing in `rules/`, `client/`, `bots/`, `tools/`, or another
level. If a test fails that is not about your numbers: stop, and say which. Never change a test to make it pass.

Say what the waves ask of the player, in one sentence; the lab's row for the level; what is still out; what you did not
check. The level goes to people after somebody has lost it once and wanted to try again.

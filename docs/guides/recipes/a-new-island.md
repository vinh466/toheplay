# Recipe: a new island for Hex Defense

A level of the campaign, on a land that is drawn already. You change one file of data, `content/levels/<land>.json`, and
write no code. Paths here are from `games/hex-defense/`; `balance` and `island` stand for `pnpm --filter
@toheplay/game-hex-defense balance` and `… island`.

## 1. Before you begin

Read your level's row in [the table of levels](../../product/games/hex-defense.md#levels): its question, hour, season
and one new thing. **Stop and say so** when the row names an enemy that `content/units.ts` has not, or anything else the
game cannot do yet: that is the work of a stronger agent. Ready today: 3.2 `bon-cua`, 3.3 `cau-dai`, 4.1 `rung-ram`, 4.2
`thung-lung`.

## 2. Begin

```sh
pnpm install --offline                                    # once, in a new checkout
island                                                    # names the lands that wait
island <land> --season <season> --hours <hours>           # as in the row; "dusk,night:3": night from the fourth wave on
```

It plays at once, at its place in the campaign, with waves that are the same on every land. They are no example:
yours are still to come.

## 3. Shape the waves

In the level's file you change `waves` and `gold`, and nothing else. A wave has `groups`, each of one `enemy`, `count`,
`gap` (steps between two; 20 steps are a second), `after` (steps until it begins) and `gate`; `health`, and the `reward`
in gold. Look at `hem-nui.json` and `song-cau.json` first: waves with a character.

- The first is one kind, few, slowly. Every kind comes alone once before it comes mixed.
- Mild early, steep late: `health` about 90 for the first three, then a quarter to a third more from wave to wave. A
  peak in the middle makes the lab weaken everybody, and then one kind of tower is enough. The last wave is told of by
  those before it.
- Each tower is there for something: crowds for cannon and frost, shells for cannon and poison, runners for bows, brutes
  for poison, or frost with cannon. Ask for two things in the same wave, and no one kind can do it alone.
- More than one gate: each has its own character. A boss closes the chapter's last level, and no other.

After each change, a look of a minute or two. It marks each line `ok` or `OUT`:

```sh
balance --quick                                           # the levels that changed; give or take 15 of 100
```

| It says | Then |
| --- | --- |
| cannon alone wins too often | longer gaps in the crowds, brutes farther apart, runners in every hard wave |
| frost alone wins too often | more runners, whom frost cannot hold, and brutes with them |
| bows alone win too often | more shells, larger crowds |
| a light is not missed | the hard waves come by night, and not in one dense file; wider gaps alone did not do it |
| without one kind nothing changes | no wave asks for it: give it one |
| `MISSED: poison`, "without it the good player …", which the look cannot see | more brutes, in the early and the middle waves |
| over 20 minutes, or under 5 | fewer waves or shorter gaps; or the other way |
| a weak player wins less than 85 at the easiest "Dễ" | from 70 on it is the land, which has little room: leave it and say it. Under 70, fewer in the waves where the lives go: `node tools/waves.ts --only <land>` |

**Tried on `cau-dai` by night:** frost alone won 70 of 100 at "Khó" with the waves it began with. With more runners and
brutes that was 0, but cannons alone had 50; with gaps of 8 to 22 in place of 4 to 14 that was 0 too, and the whole
measure said the same. Three looks.

The weak player lost its lives there in waves 2 to 6 only, and changes of the late waves hardly moved a number: begin
with the early ones.

Strength is not yours to set: the lab finds it. Stop when every line is `ok`, or after ten looks: then go on with what
was best.

## 4. Measure, look, check

```sh
balance --write                                           # in the background: 5 to 15 minutes, this level alone
node apps/play/dev/scenes/make.ts hex-defense <land>      # from the root: the island untouched, and its last wave
pnpm lab shots hex-defense-<land> hex-defense-<land>-dot-cuoi
pnpm check
```

- `MISSED`: it is new, and comes of your level, also where it names a tower and no land. Once more from 3, five looks at
  most, and a second measure. **Still missed: stop there.** Hand the better of the two over as it is, with `pnpm check`
  red at `test/record.test.ts` and nowhere else, and name the line. Whether the land, the wish or the target gives way
  is for whoever gave you the work. Change no test and no target.
- Open the pictures, three sizes: the whole land is there.
- Then play ([how](../development.md)): `pnpm dev`, and two waves from `pnpm agent dev "scene hex-defense/<land>" see …`.
  The last wave from near: `"scene hex-defense/<land>-dot-cuoi" "tap Chơi tiếp" "run 3" shot`, then tap the red on the
  small map, by its pixels, and `shot` again. Can each kind be told from the others?

## 5. Your lane, and handing over

`pnpm check-lane a-new-island <land>` says whether you left it. Of these you write the level's file; the commands write
the rest. Not another level. If a test fails that is not about your numbers: stop, and say which.

```lane
games/hex-defense/content/levels/<land>.json
games/hex-defense/content/order.json
games/hex-defense/content/files.ts
games/hex-defense/scenes/<land>.json
games/hex-defense/scenes/<land>-dot-cuoi.json
games/hex-defense/test/balance.json
games/hex-defense/test/known.json
games/hex-defense/test/sketches/<land>.json
```

Say what the waves ask of the player, in one sentence; the lab's row for the level; what is still out; what you did not
check. The level goes to people after somebody has lost it once and wanted to try again.

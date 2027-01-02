# Recipe: a new small game

One board, cards, numbers or words, one player, by touch. You need this page and the files it names, nothing else. For
3D, a HUD of its own, several players or anything the hub must learn: stop, that is not this recipe.

## 1. Before you begin

Write four lines, and ask whoever gave you the task when one cannot be told from it:

- what the player does, in one sentence;
- when a round is done, and that it can always be done;
- what makes the next round a little harder, and where that stops; or that every round is alike;
- what is kept when the player leaves: everything, after every move.

Calm is the rule of the house: no countdown, no lives, no streaks, no coins, nothing that blames the player.

## 2. Begin

```sh
pnpm new-game <id> --vi "<Tên>" --en "<Name>"
pnpm dev                                          # stays; in the background
pnpm agent dev "open <id>" "shot start"           # a game called Lamps plays already
```

It wrote `games/<id>/`, the game's page and the lists that name every game. Nothing else has to know the game.

## 3. Make it yours, in this order

| File in `games/<id>/` | What to do |
| --- | --- |
| `rules/index.ts` | Your state, your moves, `init`, `apply`, `isWon`, `restore`. Plain data, no screen, no clock, no `Math.random`: luck comes from the seed. |
| `test/rules.test.ts` | Your rules: every kind of move, a round played to its end, that every start can be won, a broken save refused. Before you draw anything: `pnpm --filter @toheplay/game-<id> test` |
| `client/words.ts` | Every word, in both languages, English first. Short; in Vietnamese "bạn" or nobody. |
| `client/play.ts` | Draws the state, turns touches into moves. Keep its shape: `build`, `draw`, `move`, `touch`, `won`. Things to touch are buttons, so Enter and Space work; on a board the arrow keys go from one to the next. |
| `package.json` | `toheplay.savesAt`: the id of something that is there from the start, see 4. |
| `client/style.css` | Only what is your game's. Colours are `var(--tohe-…)`, never your own; `--hue` turns them all. |
| `scenes/almost.json` | A save one move before the end, so that the end is seen in one call. |
| `client/cover.svg` | 1600 × 900, your game's own things, no words. |
| `game.json` | `hook`: one line under the title, at most 60 characters. |
| `docs/product/games/<id>.md` | Pitch, rules with their numbers, modes, size. No `<…>` is left. |

`client/main.ts`, `vite.config.ts` and `tsconfig.json` stay as they are. What the shell does for you is said at the
types of `Shell` in `packages/game-ui/src/shell/index.ts`: menu, pause, sound, saves, "back", the card at the end.

## 4. What goes wrong

- **The element in `package.json`, `toheplay.savesAt`,** is tapped three times in a row by a robot, in a new game. It is
  there from the start, the first tap saves, and no tap covers it or takes it away.
- **Something waits** (two cards turn back after a second): stop it in `pause`, go on in `resume`, and let a save taken
  in between open well.
- **`readonly` lists in the state** do not fit `shell.save`: leave `readonly` out of `State`.
- **A picture drawn in code:** put SVG into `innerHTML` or a file. `createElementNS` needs an address with `http:`, and
  no game may hold one.
- **A dog-eared look:** things to touch are 44 px at least, round or softly cornered, with no edges drawn; what comes
  and goes does it softly (`shell.turn`, a transition), and not at all for who asked for less motion.

## 5. Look, play, check

```sh
pnpm agent dev "scene <id>/almost" see "tap <name>" "shot won"    # and play one whole round from its start
pnpm lab shots <id>                                               # the start and each scene, by day and night, three sizes
pnpm exec biome check --write games/<id>                          # lays the files out as the repository does
pnpm check                                                        # before you hand over; says what is wrong and where
pnpm conformance <id>                                             # the game with a hub, in three browsers
```

`tap` takes the name a screen reader says, or a part of it. Where a round hides something, `pnpm agent dev "keep peek"`
writes the save to `scenes/peek.json`: read the answer there, and delete the file.

## 6. Your lane

`pnpm check-lane a-new-game <id>` says whether you left it. You write in your game's folder and on its page; `pnpm
new-game` and `pnpm install` wrote the rest. If you need more, or a test elsewhere fails: stop, and say what is missing.

```lane
games/<id>/**
docs/product/games/<id>.md
pnpm-lock.yaml
.env.example
deploy/helm/toheplay/ci/values.yaml
deploy/cluster/values.yaml
```

Hand over in at most fifteen lines: what the game is; the last lines of the two checks; the pictures' paths; what you
decided by yourself; what you did not check.

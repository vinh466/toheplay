# Recipe: a new enemy for Hex Defense

An enemy that walks like the others and differs by its numbers and its look. You write five short pieces; the types and
the tests name each place that waits for one. Paths are from `games/hex-defense/`. `models`, `bake` and `look` stand for
`pnpm --filter @toheplay/game-hex-defense models`, and so on; `pnpm check` and `pnpm check-lane` run at the root.

## 1. Before you begin

Its row in [Enemies](../../product/games/hex-defense.md#enemies) must say, in numbers: `health`, `speed`, `armour`,
`hold`, `gold`, `harm`; what it asks of the player; its name in both languages. **Stop and say so** when

- a number is missing: you do not make one up;
- it *does* something besides walking (heals, splits, hides, flies). That is a deed in `rules/`, and the work of a
  stronger agent;
- `models` shows no free model that fits. Do not fetch one.

## 2. Numbers first

1. `content/units.ts`: its name in `EnemyKind`, its row in `ENEMIES`. No game that is there changes by it, so `RULES`
   stays as it is.
2. `pnpm check`. It fails, and that is your list: types name `looks.ts` and `copy.ts`, each with the line, and some
   tests fail until the last step is done. Every error is yours.

## 3. What it looks like

1. `models` prints the free models, each with a row for `tools/monsters.ts`. Take one whose **outline** is unlike the
   others': it must be known at 25 px and without colour. Leave the one that is the image of an idea on the page (the
   ghost). Give each part a paint: the body its own, the rest one that is there, lighter or darker than it. Its own
   colour is a new line at the **end** of `OWN` in `client/scene/paints.ts`, by day, at dusk and by night (elsewhere it
   changes every model).
2. `client/scene/enemies/<kind>.ts`, like `shell.ts`: `size` is its radius on the road (a walker 0.34, a shell 0.38, a
   brute 0.58), and its line in `client/scene/looks.ts`.
3. `bake` makes its model, and again after each change in `tools/monsters.ts`. It stops at a part without a paint, and
   says which.
4. `look <kind>` takes two pictures in a few seconds, by day and by night, between a walker and a brute. Open them: is
   it told apart from both, and as large as `size` says? Arms that stand out count as its width: then raise `reach`, 1.1
   for a ball, up to 1.6. `stride` a picture does not show: about 1.7 for who hops, 3.5 for who strides.

## 4. What is said of it

`client/ui/copy.ts`: its name in Vietnamese and in English, one or two words, for a child, without threat. What stops it
is worked out from the numbers, and a test holds it against the page. If they do not agree, the row on the page is at
odds with its own numbers: stop, and say it.

On the page its row becomes `MVP`, and the third column names the towers as the other rows do.

## 5. Check

```sh
pnpm exec biome check --write games/hex-defense     # lays your files out
pnpm check                                         # types, words, page, model
pnpm --filter @toheplay/game-hex-defense exec vitest run test/models.test.ts test/scene.test.ts test/monsters.test.ts
```

No level has it yet, and none has to: it comes to players with an island ([recipe](a-new-island.md)) that asks for it.
Do not put it into a level that is there; that changes a game people have won.

## 6. Your lane, and handing over

`pnpm check-lane a-new-enemy <kind>` says whether you left it. In these files only what is about your enemy is yours. If
a test fails that is not about it: stop, and say which.

```lane
docs/product/games/hex-defense.md
games/hex-defense/content/units.ts
games/hex-defense/client/scene/enemies/<kind>.ts
games/hex-defense/client/scene/looks.ts
games/hex-defense/client/scene/paints.ts
games/hex-defense/client/scene/models/monsters/<kind>.glb
games/hex-defense/client/ui/copy.ts
games/hex-defense/tools/monsters.ts
```

Say what it asks of the player, in one sentence; the two pictures; what you did not check.

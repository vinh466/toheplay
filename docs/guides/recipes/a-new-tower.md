# Recipe: a new tower for Hex Defense

A tower that shoots and differs by its numbers and its look. You write five short pieces; the types and the tests name
each place that waits for one. Paths are from `games/hex-defense/`. `look` stands for `pnpm --filter
@toheplay/game-hex-defense look`; `pnpm check` and `pnpm check-lane` run at the root.

## 1. Before you begin

Its row in [Towers](../../product/games/hex-defense.md#towers) must say, in numbers for each of its three levels: cost,
reach, seconds between two shots, damage, and what its hit does (a group, frost, poison); what it is best against; its
name in both languages. **Stop and say so** when

- a number is missing: you do not make one up;
- it does something no tower does yet (makes others faster, blocks the road). That is a rule, and the work of a stronger
  agent;
- there are six towers already. More do not fit on a small phone.

## 2. Numbers first

1. `content/units.ts`: its name in `ShooterKind`, its three rows in `TOWERS`. A second is 20 steps: `wait` and `flight`
   are in steps. No game that is there changes by it, so `RULES` stays as it is.
2. `pnpm check`. It fails, and that is your list: types name `looks.ts`, `effects.ts` and `copy.ts`, each with the line,
   and some tests fail until the last step is done. Every error is yours.

## 3. What it looks like

1. `client/scene/towers/<kind>.ts`: begin with a copy of the tower that is nearest to yours (`cannon.ts` turns to where
   it aims, `arrow.ts` and `poison.ts` do not), and its line in `client/scene/looks.ts`. It stands on the stone foot of
   all (`foot(to)`), and is built of the plain shapes in `client/scene/shapes.ts`. Its **outline** must be unlike the
   others'.
2. Each level is a little more than the one before: higher, or with one part more. `top` is its height; a test says when
   that is wrong.
3. `chart` are two colours, for a light plate and a dark one. A test says when somebody who sees few colours would take
   them for another tower's. Violet is free: `#7361e4` for the dark one, a darker one for the light.
4. `look <kind>` takes two pictures in a few seconds, by day and by night, of all three levels shooting. Open them.

## 4. What it sounds like, and what is said of it

1. `client/sound/effects.ts`: `shot-<kind>` and `lands-<kind>`, each `like` a sound that is there, at a `rate` of its
   own: 0.8 is heavier, 1.25 lighter. Make no recording.
2. `client/ui/copy.ts`, in Vietnamese and in English: its name, a single word; and one line about what it does, as short
   as those beside it, for a small phone has no room for more.

On the page its row becomes `MVP`, its English word in brackets behind the name. Where your tower stops an enemy too, a
test names that enemy: add the word to its row, "Asks for", as the others stand there (`slings`), if that is what the
page means too. Where your row says your tower is not for it, numbers and page are at odds: stop, and say it. A last
form is no part of this: a tower has three, or none.

## 5. Check

```sh
pnpm exec biome check --write games/hex-defense     # lays your files out
pnpm check                                         # types, words, page, sounds, colours
pnpm --filter @toheplay/game-hex-defense exec vitest run test/near.test.ts test/scene.test.ts test/figures.test.ts
```

No level has it yet, and none has to: a level names its towers, and it comes to players with an island
([recipe](a-new-island.md)). Do not put it into a level that is there; that changes a game people have won. Whether it
is worth its price, the lab says then.

## 6. Your lane, and handing over

`pnpm check-lane a-new-tower <kind>` says whether you left it. In these files only what is about your tower is yours. If
a test fails that is not about it: stop, and say which.

```lane
docs/product/games/hex-defense.md
games/hex-defense/content/units.ts
games/hex-defense/client/scene/towers/<kind>.ts
games/hex-defense/client/scene/looks.ts
games/hex-defense/client/sound/effects.ts
games/hex-defense/client/ui/copy.ts
```

Say what one builds it for, in one sentence; the two pictures; what you did not check.

---
id: ARCH-packs-and-studio
title: Levels as packs, the Studio, and where the server keeps them
status: draft
date: 2026-12-29
sources:
  - docs/decisions/0016-levels-as-packs-and-a-studio.md
  - docs/decisions/0017-grow-by-roles-and-rooms.md
  - docs/research/2026-12-29-numbers-settings-and-growth.md
  - docs/architecture/hex-defense.md
---

# Levels as packs, the Studio, and where the server keeps them

How new content gets from the person who makes it to the people who play it. The decisions are in
[ADR-0016](../decisions/0016-levels-as-packs-and-a-studio.md) and
[ADR-0017](../decisions/0017-grow-by-roles-and-rooms.md). How it is done here is the master's proposal `[A]`.
Parts not in the code name the packet that brings them, in *italics*.

## 1. The whole way

```
 Studio (the game's second page)                      phone
  draft ─► tool ─► pack ─► checks ─► machines play      ▲ from the next game on
                    │                 maker wins        │
                    ▼                                   │
        step 1: a file in the repository ─► built into the game
        step 2: hub ─► server: check again ─► keep ─► offered list ─► hub keeps it ─► game
```

## 2. A pack

| Part | What | Who reads it |
| --- | --- | --- |
| `format`, `version` | `thu-thanh/level`, and the version of this form | everyone, first |
| `rules` | The version of the rules it was made for | game, server |
| `id` | Its name in a list and in a save | everyone |
| `hash` | SHA-256 of the whole file but this, `text`, `grades` and `draft`, written in one fixed way | everyone |
| `play` | What a game is made of, below | rules, scene |
| `text` | Name and hint, Vietnamese and English | panels |
| `grades` | If given, `easy` and `hard`: the enemies' health at "Dễ" and "Khó", in percent of the level's. A game carries its number with it, so another one changes no hash | rules |
| `draft` | [The sketch](#a-sketch), if there is one. Only for editing; a build leaves it out, so no phone loads it | tool, Studio |

| In `play` | How it is written |
| --- | --- |
| `land` | Rows of text, odd rows half a cell to the right: `.` free, `#` road, `=` a road over the sea, `~` river, `t` tree, `o` rock, a space is sea |
| `heights` | If given, rows of digits, a step each, in the same places; without it all is at 0. A sloped cell has the height of its low end |
| `slopes` | If given, for each road cell that climbs: `at`, the direction `to`, and `rise`, one or two steps |
| `rivers` | If given, each `at` a column and a row, and its `way` in digits, as a road's; the ends may lie in the sea or in another river. Its cells are `~`, or road where a bridge crosses |
| `look` | `season`: `green`, `autumn` or `snow`; `hours`: from which wave on it is `day`, `dusk` or `night`. The first holds from wave 0 |
| `gates` | Each `at` a column and a row, with one or more `ways`: a string of digits, each the direction of one step, 0 to 5 clockwise from the east. So a road has no gap, and all end in one cell, the keep |
| `waves` | Groups (which enemy, how many, how far apart, when, from which gate), health in percent, reward |
| `strength` | Percent on the health of all its enemies, over what each wave says. [The lab](hex-defense.md#the-lab) finds it |
| `gold`, `lives`, `towers` | What one starts with, and what may be built |
| `options` | If given, there are last forms: `forms` 3, 2 or 0 to choose from, `each` `once` or `any`, `aims` true or false, and `open`, the names of those that whoever starts the game may choose. What is left out is the first of these; `open` is then empty |
| Later | Whose land *(td-coop)* |

- **The cells are the truth, not the sketch:** a newer tool may draw the same sketch otherwise. Every sketch in the
  repository is drawn again on each commit and must give the cells beside it; the Studio says so when it opens a pack
  where it does not.
- **Whole numbers only** in `play`, each with a smallest and a largest value. A name the form does not know is a fault,
  so a slip of the pen is found.
- **Version 1 is a promise from the day a pack leaves the repository** *(packs)*. Until then it may still grow. After
  that a changed form is version 2, with code that reads both.
- **`node tools/seal.ts`** names a file again after a change; a test fails if someone forgets.
- **Which levels are built in, and in which order,** is `content/order.json`, a list of ids. `content/files.ts` is made
  from it (`pnpm --filter @toheplay/game-hex-defense run list`), for a build takes only what a file names; a test fails
  when it is out of date.
- **A level that is not whole** is a file of its own kind, `thu-thanh/unfinished`: the same form, with the last good
  cells beside the sketch as it is now. Only the Studio opens it; the game and the shelf refuse it.
- **Other kinds later:** `thu-thanh/numbers` for the table of towers and enemies. Every level is played by machines
  again after such a change.

### A sketch

What a person paints and sets; `sketch/` turns it into cells. It is data, in the same columns and rows as `land`.

| In `draft` | How it is written |
| --- | --- |
| `land` | Rows of text: a digit is land at that height, a space is sea |
| `cover` | If given, rows of text: `.` stays free, `t` is wood, `o` is rock; at a space the tool decides. A road or river passes over it only at a point set there |
| `keep`, `ways` | The keep; for each road its gate and the points it passes, without the keep |
| `rivers` | If given, points from spring or sea to sea or another river |
| `wish` | If given, how many of 100 games an ordinary player should win. For the lab; nothing is drawn from it |
| `tried` | If given, [the proof that the level is finished](#4-the-studio): the hash and the version of the rules it belongs to, how many of 50 games each kind of machine won, and that its maker won. Only the Studio and the tests read it |
| `woods`, `clear`, `bends` | How much of the open land is wood, in percent; how many cells beside a road stay clear of it; how much roads wind, in percent |
| `bridges`, `seed` | Whether roads may cross the sea; another number gives other woods and bends |

- **The same on every machine.** Only the four operations and whole numbers' bits, no sine and no root: checked in
  Node, Chromium and WebKit on every pull request.
- **What the tool sees to:** a coast with one stretch of water beside each cell, of four sides at most; no sharp turn;
  a river crossed square on, the sea on straight bridges; no two roads side by side. A road joins another at the point
  its maker sets there, and follows it from there on; it leaves one that begins with the same points after the last of
  these. Neither happens on a bridge. Where they meet, both have the same height.
- **A sketch that does not work gives faults, each a code and its cell:** a point at sea or in a river, a point that
  cannot be reached from the one before it or that a road misses, roads that touch, that come out the same, or that
  meet at heights no slope joins. Then a person moves a point.
- **Its limits:** 1,150 cells of land, 12 ways and 4 for a gate, 6 rivers, 40 points a line, none twice. The largest
  sketch they allow takes less than 2 s, so a page that draws while one paints does it beside the picture, in a worker.
- **Heights, slopes and rivers** are written into the level's file with the cells, so the game follows no rule of the
  tool. A test reads each file back and compares it with its sketch, cell by cell.
- **`pnpm --filter @toheplay/game-hex-defense draw`** draws every sketch again, prints what changed, and seals. If
  one has a fault, all faults are listed and no file is touched.

## 3. The four parts under two pages

| Part | Does | Runs in |
| --- | --- | --- |
| `rules` | The game, and the trial table | page, worker, Node |
| `level` | Pack, its checks, the tool that makes land from a sketch | page, worker, Node |
| `scene` | Land in, picture out. It takes a renderer and gives everything back; no value for the whole page | page |
| `bots` | Players of three kinds, and the search for a strength | worker, Node |

The game and the Studio are two thin pages over them. The lab of the command line uses the same `bots`. They are folders
of `games/hex-defense`, not packages: only this game uses them. Loading a file never changes a number.

## 4. The Studio

`pnpm lab studio`, then the address it prints. It needs no Docker. A small server on this machine
(`tools/studio.ts`) gives the page and writes levels; nobody else on the network reaches it.

| Place | On it |
| --- | --- |
| Left | Levels; brushes for land, sea and height; woods; roads and gates; the map's rules |
| Middle | The land as it will look; points to drag; what is wrong, said where it is wrong |
| Right | The waves; machines play: how often they win and at which wave they fall; "Dò độ khó" (find the strength) |
| Above | Undo, open, export, "Chơi thử" (try it) |

- **For a computer,** 1280 × 800 and more. Not for phones.
- **While something is wrong** the last good land stays, and playing and writing into the game are off. Export always
  works, and marks such a file as unfinished.
- **Finished means three things:** the checks find nothing, each kind of machine has played 50 games, and the maker has
  won it. Any change of the level or of the rules voids it, and undoing the change brings it back. A missed target of
  [the balance](../product/games/hex-defense.md#balance) is shown and does not stop anybody. The tests ask less than the
  Studio: a level that has a proof has one that reads, on the cells of its sketch. So new rules or a new strength stop
  nobody; `tools/balance.ts` names at its end the levels nobody has won as they are now, and the Studio's list marks
  them.
- **Writing into the game** takes a finished level only. The server checks it again with the game's own code, is given
  an id of at most 40 characters and never a path, and refuses when somebody changed the file since it was opened. A new
  level goes to the end of the order. When the strength is not what the search found for this very level, the Studio says
  so and writes it all the same. A person commits it.
- **After a new level** `node tools/balance.ts --write` has to run once, and plays that level alone; the tests say so until
  then. `node tools/island.ts <land>` makes a level of a land that waits in `test/sketches/`
  ([recipe](../guides/recipes/a-new-island.md)).
- **Its name first:** the id belongs to the content, so renaming a level voids what was played.
- **A stroke is one undo.**
- **The draft is kept in the browser** as one works, for each port alone, so all branches on a machine share it. A level
  is open in one page at a time. A draft that this build cannot read is listed with its reason, can be saved as a file
  and is never written over; one of a level that this branch does not have is listed as a draft. When the storage is
  full, leaving a level asks first and offers the export.
- **Names it does not know** at the top of a file are carried along unchanged, and it says so once. The game's own reader
  refuses them.
- **How it is built:** `studio/draft/` is a level as a value and all that changes it; `studio/bench/` which level is open
  and where it is kept; both without a page. `studio/work/` the workers that draw and play; `studio/view/` the land and
  the pointer; `studio/panels/` the rest of the page.
- **Not in step 1:** two views side by side, a brush for houses, sizes of enemies' groups for each gate, new towers.

## 5. On the server *(packs)*

| Table in `tohe_packs` | Holds |
| --- | --- |
| `pack` | game, hash, kind, version of the rules, the packed file, who, when. Never changed |
| `offer` | game, place in the list, hash, since when. Changing it is publishing or going back |
| `trail` | who published or took back what, and when |

| Asked by the hub | By | Gives |
| --- | --- | --- |
| The list of a game | every player | place, hash, size; answered from a kept copy when nothing changed |
| A pack by its hash | every player | the file, kept for ever |
| Keep a pack | `maker` | checked by the game's own `check`, in a worker with limits of time and memory; then its hash, or what is wrong |
| Offer, take back | `maker` | the new list |

- **The game asks through the contract:** an optional capability `packs` with `list`, `read` and, for the Studio,
  `publish`. A game without it, or without a network, plays the levels built in.
- **The hub fetches ahead** the packs of the list and keeps them with the game, so they play offline. What a save or a
  room still names is not thrown away.
- **Limits** `[A]`: 64 kB a pack, 100 levels a game, 30 packs a day for a maker.
- **Most levels cost no answer of the server at all:** a pack is a file that never changes.

## 6. When something goes wrong

| What | What happens |
| --- | --- |
| A pack does not match its name | Refused; the hub fetches it again once, then offers the built-in level |
| A pack needs newer rules | The level shows "Cần bản mới" (needs the new version); the rest plays |
| A published level turns out bad | Pointing at the older pack; games under way end with theirs |
| Two makers change one level | The second is told that the list has moved on, and decides |
| The server is away | Everything already kept plays |

## 7. Tests

- Written out and read again: the same hash and, played by a bot, the same fingerprint, in Node, Chromium and WebKit.
- A spoiled file of each kind is refused with its own reason, by the same code in the page and on the server.
- Every built-in level is a pack that passes the checks, on every commit.
- The Studio is played by script: drag, undo, export, import, try, in Chromium and WebKit.

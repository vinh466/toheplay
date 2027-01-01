---
id: ARCH-hex-defense
title: How Hex Defense is built
status: draft
date: 2026-12-28
sources:
  - docs/product/games/hex-defense.md
  - docs/research/2026-12-28-hex-defense-deep-dive.md
  - docs/research/2026-12-28-large-maps-and-co-op.md
  - docs/research/2026-12-28-borders-campaign-and-bosses.md
  - docs/research/2026-12-29-acting-on-a-cell-and-last-forms.md
  - docs/research/2026-12-29-numbers-settings-and-growth.md
  - docs/research/2026-12-28-engines-and-growth.md
  - docs/research/2026-12-30-a-hud-before-code.md
  - docs/decisions/0014-a-frame-for-many-games.md
---

# How Hex Defense is built

The design of `games/hex-defense`: what a player gets is in [the game's page](../product/games/hex-defense.md), numbers
and trials in the [deep dive](../research/2026-12-28-hex-defense-deep-dive.md), the [round on large maps and
co-op](../research/2026-12-28-large-maps-and-co-op.md), the [round on borders, levels and
bosses](../research/2026-12-28-borders-campaign-and-bosses.md) and the [round on acting and last
forms](../research/2026-12-29-acting-on-a-cell-and-last-forms.md). A part that is not in the code yet names the packet
that brings it, in *italics*; the order of packets is in the
[plan](../plans/p3-mvp/plan.md#m9--the-tower-defense-alone). How a new level is made and
reaches a phone is a page of its own: [packs and the Studio](packs-and-studio.md).

## 1. Parts

```
 taps, keys ─► ui ──command──► rules ──events──► scene, sound
               ▲                 │ state            ▲
               └────── read ─────┴──────── read ────┘
 clock  : screen time ─► steps           save : state ─► save()
 net    : orders ⇄ hub ⇄ server          (together only)
```

| Folder | What | May import |
| --- | --- | --- |
| `rules/` | The game as a pure machine: state, commands, events | `rules`, `content` |
| `content/` | Towers, enemies, levels: numbers and text | `rules` for types and hexagons |
| `sketch/` | The tool that makes a level's cells from a sketch. Not part of what phones load | `rules` |
| `bots/` | Machines that play whole games: how they judge, three skills, what they are held against. Not part of what phones load | `rules`, `content` |
| `studio/` | [The page on a developer's machine](packs-and-studio.md#4-the-studio) where levels are drawn. Not part of what phones load | `rules`, `content`, `sketch`, `bots`, the game's own parts |
| `client/scene/` | The picture: camera and what moves it, land, one file for each tower and enemy, what moves, the chosen block, hours | `rules`, `content`, Three.js |
| `client/settings/` | What a player can set, and which value holds | nothing |
| `client/sound/` | What is heard: the music of each hour, how loud | `rules` and `client/settings` for types, the kit |
| `client/hud/` | What is on the screen beside the land, as a list; where each thing stands; its drawing and its real buttons | `rules`, `content`, `client/settings`, `client/ui` for words, Three.js in what draws |
| `client/ui/` | How the game ended, words, letters, fingers and keys on the map, the small map: plain DOM | `rules`, `content`, `client/settings`, the SDK for its types |
| `client/net/` *(td-coop)* | A seat in a room | `rules` |
| `client/` | [The flow](#2-flow-and-clock), the clock, the save; the only place that knows all of the above | everything |

- **Data goes one way.** A tap becomes a command; the rules take it or refuse it; the scene and the panels read what
  came of it. Nobody but the rules changes the state.
- **No bus, no container.** A step returns its events in a list, and each part is given what it needs when it is made.
  Both would hide who calls whom in a game of this size.
- **The panels hold no state of the game.** They are shown it and say what was asked; the flow decides.
- **A test keeps the borders** of this table, import by import (`test/borders.test.ts`). `rules/`, `content/`,
  `sketch/` and `bots/` are also compiled without the browser's names (`tsconfig.pure.json`), and may use of `Math` only
  what every engine computes alike: no sine, no root, no power.

## 2. Flow and clock

- **The flow is one file that joins parts,** `client/game.ts`: page, pictures, the hub's word, the save. Each part is
  given the few functions it needs, and knows no other part's insides:

| Part of `client/` | What it holds |
| --- | --- |
| `play.ts` | One game on one level: state, scene, clock. It goes away and gives back all it held of the graphics card |
| `acting.ts` | The chosen cell: what was touched there, what the next touch does |
| `menus.ts` | What lies over the land, and what its buttons do |
| `showing.ts` | What is on the glass: the list for the HUD, the line of text, when they are told again |
| `seeing.ts` | Where a cell stands on the glass, whether the keep is in danger out of sight, and whether the player has had the whole land on the glass |
| `hearing.ts` | Sound, music, the phone's tremble |
| `campaign.ts` | Which levels are open, and what was won in each |
| `later.ts` | The levels after the first, when they come |
| `back.ts` | The way out: what "back" closes in each state |
| `ways.ts` | One way between all screens: which one is gone, what is made for the next meanwhile, when the title lives |
| `veil.ts` | The cloud between two pictures; `cloud.ts` paints it |
| `voyage.ts` | The sea between the islands under a finger, and the ground of the land one looks at, laid ahead |
| `living.ts` | The title's day: what drifts, passes and falls, its light and its season |
| `lesson.ts` | Which line helps now; a table of what is new, told by the first level that has it, when it is due. Nothing of it is saved |
| `models.ts` | The models a level needs |

- **Another level in the same page** is another `play`; the page, the HUD and the sound stay, and the settings hold the
  new level's id.
- **The clock** turns screen time into whole steps, 20 a second. One picture brings at most 100 ms; a longer gap is
  dropped, not caught up. The picture is drawn between the last step and the next.
- **Speed** is more steps for the same time. **Pause** is none; commands are still taken, so one may look and build
  while time stands. **Reading** is a fifth of the steps, alone and only while a cell is chosen during a wave
  ([Q-050](../questions.md#q-050-how-does-one-act); a setting); a line on the map says so. It is the clock's own affair:
  the rules never know, so a game is the same however long one reads.
- **Drawn only when something changes**, so a waiting game costs no battery.

## 3. State, commands, events

- **The state is one plain object** of whole numbers, small enough to save whole. No classes and no entity system: 120
  towers and 400 enemies take 0.6 ms of the 50 ms a step has.
- **A command** is data: its type, its player, its cell. The same function says whether it is allowed to a button, to
  the rules and to a friend's phone.
- **The order of a step** is part of the rules: enemies come, walk, reach the keep; poison works, fires burn,
  shots land, hit, kill, pay (`rules/blows.ts`); bosses do their deeds; towers aim and shoot (`rules/shooting.ts`); the
  wave ends. Commands go in before the step.
- **No clock, no chance, no fractions in the rules.** What needs chance takes it from a seed in the state
  (`packages/rules`) *(td-content, endless)*.
- **A last form is a record, not a kind** (`content/forms.ts`;
  [Q-052](../questions.md#q-052-does-a-tower-end-in-a-last-form-chosen-from-several)). A tower keeps its kind and may
  hold a form: numbers like those of a level, and a few of nine small deeds the step knows: several targets, a shot that
  runs on in a line, the strongest first, through armour, fire left on the road, a shot in three parts, all in reach at
  once, standing still, brittle. A new form is a new record; only a new deed is new code. Fire is the one thing that
  lies on the road, so it has a list of its own in the state. What forms add to a state is there only while it is used,
  so games without them stay the same byte for byte. Who stood still cannot be stopped again for three seconds (`CALM`),
  or two such towers would hold a road for ever.
- **`form` and `aim` are commands** like any other: with a player and a cell, asked of the same function,
  in the row of orders with friends. The level says whether there are forms and how many of each a player may have
  ([Q-053](../questions.md#q-053-how-many-towers-may-take-the-same-last-form)); a tower without an aim of its own takes
  who is nearest to the keep, or whom its form is made for. Frost takes one it can still slow before any other,
  whatever its aim.
- **A boss is an enemy with a deed:** a record in `content/units.ts` says which and with what numbers, `rules/deeds.ts`
  has one function for each kind of deed, and nothing asks for a boss by name. Deeds are done once a step, after the
  blows have fallen and before the fallen go, so who falls still does its last. The state holds how often it was done,
  only on who did one, so games without bosses stay the same byte for byte. It leaves two events, `came` and `deed`, for
  the sound and the spoken words. `client/hud/boss.ts` says who leads a wave and how much of it is left, for the plate,
  the bar and what is spoken; `client/scene/way.ts` lays the arrows on its road, read off how far it has walked, so they
  stand still in a pause and are the same after a save.
- **Gold is given out in one place** *(td-coop)*: when an enemy falls, from the damage each player did to it, in whole
  numbers; what does not divide goes to the one who struck last. A level names the way of sharing, so alone and together
  run the same code.
- **How strong the enemies are is in the state,** with its number, from the start of a game (`rules/grade.ts`; the code
  says grade, for `strength` is the level's own). So game, save and replay agree, and a later run of the lab changes no
  game under way. At "Vừa" nothing is there, so such a game is the same byte for byte as before there was a choice.
- **Poison is in the enemy it works in,** with whose it is and until when, and only while it works, so games without it
  stay the same byte for byte. It strikes like any blow, in the order above, and its event says `isPoison`, for what one
  sees and hears must not take it for a shot each second.
- **A fingerprint** of the state tells whether two copies are the same game. Every change of rules or numbers changes it
  on purpose, in the same commit.
- **Versions.** `RULES` is a whole number, raised with every change of rules or numbers that changes a game. A save
  names it, and the hash of its level, so a changed level alone needs no new version. A game under way from other rules
  or from a changed level is dropped with one line on the title; the speed, the settings and the lamps won are kept
  (save version 3, and 4 where the game under way has a strength, for an older game would play it on at "Vừa"). It stays in the save until something is done in a new game, so a phone with an older version of the
  game does not take it away; what a newer version adds beside comes back as it was (`client/save.ts`). A save that
  cannot come from these rules is refused, such as a boss that did more than its kind can do. The strength chosen last is
  in the save as a word; one that only a newer version knows is carried along and played as "Vừa".
- **A game whose level is not here yet** stays in the save too, whatever is played meanwhile, and takes its place again
  once its level is here and nothing else is under way. Until then the game being played is not saved, only its lamps;
  a line says so.

## 4. Grid, maps, levels

- **Hexagons in axial coordinates** `q, r`; the squared distance is q² + qr + r², so no square root and no rounding
  enters the rules. A cell is 1024 units.
- **A map is a sketch**: a person paints land, heights and what must stay free, wood or rock, and sets the points of
  roads and rivers. A tool on the developer's machine, `sketch/`, turns it into cells: a clean coast, rivers and roads
  that join, bridges and slopes only where a road runs straight, and woods where nothing is built. The cells are checked
  in as text, a line for each row; a phone never runs the tool. [Its form](packs-and-studio.md#a-sketch). Lands for
  friends come with *td-coop*. The cells say wood or rock and no more; which trees, hills, mountains or houses stand
  there, `client/scene/dress.ts` chooses by what lies around, the same each time.
- **A level** is one file, `content/levels/<id>.json`: its land, gates and roads, waves, gold and lives, and the towers
  it opens. The rules get the level and know no other. [Its form](packs-and-studio.md#2-a-pack) grows with the packets
  that read more of it: whose land *(td-coop)*.
- **Reading a level never throws.** `readLevel` gives the level, or a list of faults, each a code and its place. The
  words belong to whoever shows them.
- **World and grid:** `client/scene/place.ts` alone turns a cell into a place in the picture and back, and says how high
  it lies: a slope, a bridge, a road between two cells. Heights are only in the picture; the rules are flat, until high
  ground is tried ([the page](../product/games/hex-defense.md#maps)).
- **A cell is free** when it is grass, holds no tower in the state, and lies where this player may build. Nothing else
  keeps count of it.
- **A level is checked before it is built into the game:** every gate reaches the keep, no road visits a cell twice, at
  least 12 free cells lie beside each road `[A]`, a wave has at most 200 enemies `[A]`, and the land has at most 700
  cells. Its heights must be such as the pieces can show: no step in a road, a bridge straight over water, and all water
  at the height of the sea, since a river's bed is open to it. Later: 1,150 cells for friends *(td-coop)*.
- **How strong its enemies are is found, not guessed.** A level's maker writes how often an ordinary player should win
  (`draft.wish`); [the lab](#the-lab) finds the one number that does it, `play.strength`, percent on every enemy's
  health.
- **A map for friends** *(td-coop)* is made for three: one third drawn once and turned by 120° twice, exact on hexagons,
  or a whole land drawn at once. A road may run on into the next land, and a boss's road goes straight over others. Each
  cell names its land: one of three, or the common one.
- **Who is missing** is told to the rules when a game starts, or by an order later: their land reads as common, the
  cells do not change. The enemies' health follows how many play. So one map serves three, two and one.
- **A level is a pack, and the Studio draws it:** `pnpm lab studio`, on [its own page](packs-and-studio.md)
  ([Q-042](../questions.md#q-042-how-are-maps-made)).

## 5. Paths

- **A fixed road** is a list of cells; an enemy holds its road and how far it is. A road that splits is a gate with
  several roads that share their first cells: the enemies of a group take them in turn, so every phone picks the same.
- **Who is nearest** is counted from the keep back, so towers choose well where roads have different lengths.
- **Open ground** (LATER, [Q-038](../questions.md#q-038-does-thủ-thành-get-open-ground-where-towers-make-the-road)): one
  field of distances from the keep, computed again when a tower is built or sold, serves every enemy. A tower is refused
  when a gate or an enemy would lose its way, or when an enemy stands on the cell or walks to it. No A*: 123 times the
  work for the same roads.

## 6. The scene

- **Three.js on WebGL.** No other package draws: tried beside Three.js' own ways, the one for instances was three times
  slower.
- **Layers, from the bottom:** water, land, things that stand on it, enemies and towers, soft light; then [the
  HUD](#9-the-hud-panels-and-input) on a canvas of its own.
- **The land is made of the free pack's pieces,** one for each cell: `tiles.ts` finds it by the sides at which a road, a
  river or the sea goes on, and how it is turned. They are merged in squares of about 45 cells. Each is one mesh with
  near shapes and simpler far ones, of which a picture draws one part. A square off the screen is not drawn. Near shapes
  are shown wherever a finger can choose a cell, from 30 px a cell; at 36 px one still sees the difference. A wall that
  a neighbour hides is not made; that saves up to 7% of the triangles where shadows are drawn too. So a picture costs
  what is on the screen, not how large the land is. A test looks at every land from the player's side and counts places
  where one sees through it.
- **One function says how high the ground is** at any point, `surfaceAt` in `place.ts`: up a slope, over a bridge.
  Towers, enemies, shots, bursts, the chosen block and the finger all ask it. A test holds it against the pieces as they
  are drawn.
- **Water is one plane,** paler the nearer land is, counted once from where the pieces cut it. Far out it has the colour
  of the sky, so it has no edge. It lies still, since between waves nothing is drawn.
- **Everything that comes in numbers is instanced:** one shape for each kind, many places. Each has room for its largest
  crowd from the start: a tower on every free cell of this level, and the largest wave a level may have. Only what is in
  the picture is sent to the graphics card. Nothing is made or thrown away while playing.
- **One small picture holds every colour,** 128 × 32: a corner names its column and how far down; the hour, the season
  and, in *td-coop*, the player's colour change the picture, not the corners.
- **Lamplight is a picture of its own,** 256 × 256, seen from above (`lighting.ts`). A script paints it, only when an
  order changed what is lit and only around that, so lamps cost it no draw, however many burn. Land, water and enemies
  read it; towers do not, for each stands on its own lit cell. No lamp is a real light. `rules/light.ts` alone says
  which cells are lit: the rules, the picture, the lamp's card and the bots ask it. One test holds the picture to it on
  every land, another the picture painted in parts to one painted whole.
- **What a lamp would light** is lit road and an outline, worked out by the land's shader from the same distance in
  cells as the rule.
- **Whose land** *(td-coop)* is a picture too: one dot for each cell with its land, its sides that are borders, and
  whether it is free. The ground reads it and draws the line, the glow, the dimming and the lit road by itself, so
  borders cost no draw; only the flags are things.
- **The chosen block** (`block.ts`) is the one cell made again, alone, with all its walls and what stands on it: raised,
  lit, and with a slightly larger wall around it for the rim. Two draws. No outline over the whole screen.
- **A tower's reach is shown by the ground itself:** the land's shader knows where each dot lies, lights the road within
  reach and draws a line where it ends. So it lies on hills and slopes as they are, agrees with the rules, which measure
  flat, and costs no draw.
- **Shadows are kept:** a part of the land around the view, a third wider than it, drawn again only when a tower is
  built, changed or sold, a block rises or sinks, the screen has a new size, or the view leaves that part or is much
  smaller than it. They are always those of the far shapes. The sun stands still, so a new hour needs none. Enemies, and
  the part of a tower that turns, throw none; enemies have a soft disc instead. The islets around the land lie outside
  that part: they are scenery, and side by side nobody sees the difference. They lie at its right only, for the title has
  its words over, under or at the left of the land; a test asks every level on every glass but a square one.
- **Who is off the screen is not drawn,** neither enemies nor a tower's head and lamplight. A tower's foot is, for its
  shadow must be there when the view arrives.
- **The islands are the lands themselves** (`scene/isle.ts`), each a scene of its own at its real size, with its season,
  its own light and the hour most of its waves have. One picture is the open sea (`scene/open-sea.ts`) and then each
  island in sight, drawn over it with the one camera moved to where that island sees it. So a new level needs no picture
  and costs nothing until one comes near it: only three at each side of the middle are made. They are made in slices
  while the title stands, and what the graphics card holds of them goes when the sea closes.
- **One way between all screens** (`ways.ts`): the old picture goes nearer or farther, a cloud closes over it, the next
  is put there, the cloud opens. The browser moves the cloud by itself, with `transform` and `opacity` alone, so this
  thread may build meanwhile. The cloud changes the picture when it hides all, and opens with the first picture after
  that. If the next is not built 400 ms after it has closed, it lights its lamps and says that one waits; the drawing of
  that first picture does not count. From the title to its land there is no cloud: it is the same scene, and the view
  comes down.
- **What comes next is made ahead:** the ground of the land one looks at is laid in slices (`scene/ground.ts`) and
  given up when one looks at another; its shaders are made and used once off the glass (`scene/warm.ts`). A new land is
  made before the old one goes, so the programs they share stay.
- **The title lives in a file of its own** (`living.ts`), asked for after the first picture and never by who wants no
  motion. One clock moves it, at most 30 times a second; the land is drawn anew only while its light turns, at most 15
  times. Spring and the morning's light are of the title alone. Who plays gets the level's own hour and season back:
  softly from the title, at once under a cloud, which also ends a soft way already begun.
- **The page around the picture** has the colour of the land's sky, and that of the sea while the islands are open
  (`--land-sky`, `--sea-sky`), so neither has to know what the other told last.
- **Shadows are kept from picture to picture,** so the islands draw theirs again only when the player chose another
  quality or the graphics card lost what it held; then their shaders are made ahead once more too.
- **Left out, with the reason:** glow over the whole screen (18 draws for one ball); `BatchedMesh` for now (it counts
  best, but Firefox lacks the call it needs, and Three.js then draws piece by piece).
- **One look for each tower and enemy,** a file each in `scene/towers/` and `scene/enemies/`: for a tower what stands
  and what turns at each level, how high it is, its lamp and its shot; for an enemy its size, its paint and its file. `scene/looks.ts`
  lists them, required by the type: a kind without a look does not compile, and nothing in the picture asks for a kind
  by name. A last form has a look of its own too: a foot, a head that turns where it aims, how high it stands and where
  its shot leaves. Looks and work of the forms (`scene/forms.ts`) load only for a level with `options`; the panel of a
  tower, its sheets and the film's rules come after the first picture, in `client/late.ts`.
- **Enemies walk and fall without a skeleton** (`scene/monsters.ts`): a texture holds where each bone is at each moment,
  and the graphics card looks it up (`walking` in `scene/materials.ts`). One draw for each kind, however many. The step
  follows the way gone, not the clock, so feet do not slide, frost slows them and a pause stops them.
- **A fall is of the picture alone:** the event says who fell, `scene/actors.ts` keeps the body for about a second. No
  rule waits for it, and a pause does not hold it. With reduced motion there is no step, no fall and no burst.
- **Two qualities:** the full one; and a simple one without shadows, with far meshes always and a pixel ratio of at most
  1.5 and a third of the pieces that fly. The player chooses. Without a choice a
  device that made fewer than 40 pictures a second in a whole wave (`client/pace.ts`) gets the simple one after it: never
  in a wave, for the shaders are made anew.
- **What answers a shot, a blow, an order** is of the picture alone too: `scene/stir.ts` says how far a tower is thrown
  back and how high it has grown, `scene/sparks.ts` where each piece that flies is. Both reckon it from when it began, so
  nothing is moved on from picture to picture, and when all is over nothing is drawn. The shadows are drawn again when a
  tower has grown.
- **It can go away.** The page has one renderer, since a phone allows few; a scene is made on it for one level, and
  `dispose` gives back everything it made. A test opens and leaves a level ten times and counts at WebGL itself: nothing
  stays but the renderer's own shaders for shadows. Whoever adds something to the scene gives it back there.

## 7. The camera

A small rig of our own (`scene/rig.ts`): a place on the land and how wide a cell is, in the screen's points. It keeps
the point of land under the fingers where it is, at its own height, stays over the land, flies to a place, and says
whether a touch was a tap: one that went nowhere and stopped nothing. Its limits and moves are in [the game's
page](../product/games/hex-defense.md#camera). It holds no picture, so it is tested without one. If it must grow,
`camera-controls` (MIT, 10.5 kB gz) does the same and more.

- **Another view is another object.** Whoever draws compares it with the one drawn last, so nothing is drawn while
  nothing moves.
- **The board tells it what fingers, wheel and keys do** (`ui/board.ts`), through an interface of its own: `ui/` knows
  no scene. The buttons and the sign are the HUD's, the small map (`ui/smallmap.ts`) is a small canvas that the HUD
  gives a place. They read the state and the view ten times a second, not in every picture, and only when one has
  changed.
- **It looks at the part of the glass that the HUD leaves.** `roomFor` says how much is covered at each side; the
  camera's middle, "home" and "the whole map" are those of the rest, while the land is drawn to every edge.
- **The view is not kept:** a game that goes on begins at home.
- **A page to try large lands** is made by `tools/try.ts`: one file with the real game on every sketched land, without
  the hub, and a button that measures the machine it is open on by a fixed tour, with the HUD and once without.
  `test/looking.ts` plays on it. No player gets it.
- **In co-op the camera is each player's own.** It is no order, so it never goes through the room and never changes the
  game.

## 8. Files: models and sound

```
 a pack (its page, its licence) ─► assets/source ─► bake ─► one .glb ─► load ─► paint by hour ─► instance
```

- **Baked on the developer's machine** by `pnpm bake`: which of the pack's 32
  colours, and how dark, goes into the corners, parts become one mesh, triangles go down to the budget, once for near
  and once for far, meshopt packs it. The result is checked in; a test bakes again and compares. `tools/pieces.ts` lists
  what is taken for land and towers, `tools/monsters.ts` for what walks. For those the clips become the table of moves:
  bones that go with another are left out, and a corner follows two at most.
- **`assets/credits.json`** names each source: page, author, licence, the day it was read, the fingerprint of the file.
  A file without an entry fails a test (REQ-GAMES-012). Where no licence came with a file, the entry names the page that
  states it.
- **The pictures on buttons and in panels are taken from the models themselves,** when they are first shown
  (`hud/portraits.ts`), and again when better models come. They cannot differ from what stands on the land, and a phone
  loads nothing for them.
- **No pictures inside models:** the platform's policy refuses `blob:` addresses, and a corner that names its colour
  needs none.
- **Loading:** land and towers are one file, each kind of enemy another; a level asks for those it has. The game waits
  for them at most 1.5 seconds `[A]`, behind the hub's own sign of loading; then it starts with plain shapes, and the
  real ones take their place when they come, in the game under way. A monster that has not come three seconds after the
  land stays plain `[A]`: it holds nobody up. The game's sound comes after the first picture and is kept for playing
  offline with the rest. Its music comes after the first touch, and only to who has turned it on: the three loops are
  files on demand (`game.json`, [ADR-0019](../decisions/0019-files-a-game-fetches-when-wanted.md)), each kept once it
  was heard.
- **The first picture waits for little script.** What a land at rest does not show, and the game can do without if it
  does not come, is a file of its own, asked for after it: all other screens and their words, the sound. Acting on a
  cell is not such a thing. Parts of Three.js's shaders that no material of the game takes in are left out of the build
  (`vite.config.ts`), 11 kB, and so is what it brings for headsets and for light from pictures, 11 kB;
  `test/shaders.test.ts` looks into the shader of each material the game makes, and the
  build fails if Three.js names a part otherwise.
- **The levels after the first are one file of their own,** asked for at once beside the models; nobody waits for it, and
  a new level adds nothing to the first script. The first is in it (`content/first.ts`), so a first-time player needs no
  other. A test follows the imports of the first script and fails if another level gets in.
- **Missing is not broken:** a model that does not load is drawn as a plain shape of its paint; sound that does not load
  is silence.
- **Sound** is MP3 decoded into memory by the kit (`packages/game-ui`), with a volume each for effects and music and at
  most 12 voices. `client/sound/` says what the game plays. Music is one loop for each hour, and only the one that is
  heard is in memory. `soundsOf` says what each event of the rules sounds like; a new tower without sounds does not
  compile.
- **All short sounds are one file** with a list of where each lies: one request, one decoding, and Vite does not put
  small files into the script. `tools/sounds.ts` says what each is mixed of, `tools/bake-sounds.ts` makes it.
- **A loop's file** holds a round and a little of the next, so it goes over without a gap although browsers put some
  silence before what they decode. `tools/bake-music.ts` cuts it; it needs ffmpeg, so no test makes it again. The pieces
  it is cut from are too large to keep here.

## 9. The HUD, panels and input

```text
 state, settings, view ──► what.ts, screens.ts ──► a list of things: place, words, picture, whether it can be pressed
                                                   │
 glass, notch, measure ─► where.ts ────────────────┴─► the same list with a box for each
                                                   │
                                        ┌──────────┴──────────┐
                                     paint.ts              press.ts
                               Three.js, its own layer   real buttons, unseen
```

- **One list is drawn, pressed and spoken,** so the three cannot differ. A new thing is a line in `what.ts` and, if it
  can be pressed, a line by its id in the part that answers it. What says what and where it stands knows no picture and no page: Node
  tests it on every glass, in every state.
- **A place, not a position.** A thing names one of [six
  places](../questions.md#q-068-where-does-each-thing-of-the-hud-stand). Where a place is full, the last ones fold
  behind one tile that turns to them.
- **One measure** for its sizes, from the glass and the setting. The styles of the panel take it as `--measure`, and the
  palette's colours as variables, so both change at once.
- **A layer of its own** over the land, drawn only when the list, the glass or a palette changes or something moves:
  while a wave runs and no number changes it is not drawn. A square for each shape; the shader works out round corners,
  slope of colour, edge and shadow, so all shapes between two pictures are one draw.
- **Letters are drawn by the browser** into one picture, at the size the glass shows them. Nunito (OFL), 600 and 800,
  Latin and Vietnamese, lies in `ui/letters/`.
- **The second half of a double tap counts only for what the first half was for** (`hud/double.ts`): what came under the
  finger meanwhile was not meant.
- **Real buttons lie under what is drawn,** without colour. A touch is seen for 80 ms at least. Without WebGL for the
  layer, or when the phone takes it away, they show themselves (`.plain`), and the game goes on.
- **Loaded after the first picture:** one file, `client/late.ts`: the settings, the islands, the ways between
  screens, the end of a level, the coming wave in full, the lesson. Without it the title, the land and the pause still
  work, and whoever asks for more is
  told. **Loaded beside the first picture:** what reads the models (`scene/reader.ts`), for the game can begin with
  plain shapes.
- **What shows a night is a late file too** (`scene/lighting.ts` with `scene/night.ts`): it paints the light and writes
  the night into the finished shaders, so a land by day keeps the lighter ones. It is asked for after the first picture
  if a level that is here has a night or a lamp, and at once by a land that does. Without it a night is moonlit, the
  same all over; the rules count on, the bars tell who is in the dark, and it is asked for again with each wave.
- **"Back"** goes one step out at a time, at most three until the player is out (`client/back.ts`): what is open at a
  cell closes, the land goes to the pause, the settings to where they were opened, the islands and the end to the title.
  The pause and the title do not take it, so the player leaves
  ([ADR-0018](../decisions/0018-a-game-may-hold-the-whole-screen.md)).

- A button at a cell holds its command, and whether the rules take it; keys press the same buttons.
- Words live in one file for each language; no word is in the code of a panel.

**Acting on a cell** (`hud/actions.ts`, `hud/chosen.ts`, `hud/near.ts`; what the player gets is [on the game's
page](../product/games/hex-defense.md#acting-on-a-cell)). The screen knows no tower by name. It draws lists, and each list answers one question about the state; so a new tower, form or setting is a line of data, and buttons, keys
and spoken labels never disagree.

| Question | Asked of | Answer |
| --- | --- | --- |
| What can be done here? | `actionsOf(level, state, me, cell)` | A list: which side of the block, name, picture, price or gain, too dear or not and by how much; the command it gives, or none if it opens the panel |
| What is this tower? | `factsOf(form)` | A list of name and number, in order, only those that apply |
| What is it worth here? | the trial table, `rules/trial.ts` | How many of a crowd, of those with armour, of the large ones |
| What is there to choose or read? | one list for each panel: `facts`; `forms` and `aim` | Options with picture, name, line, price and why not; notes; what comes next; the one button |
| Where does all of it stand? | `placeNear(way, parts, block, free part of the screen)` | A box for each button and for the card, and how far the map must glide |

- **One panel draws every such list.** A fourth use is a new list, not a new panel. A sheet at the bottom upright on a
  phone, a column at the right otherwise. What has no room is left out, the plain numbers last.
- **The placing is a pure function.** It gets sizes and gives boxes, and touches neither the DOM nor the camera. So the
  page and the test ask the same function: the test asks it about every cell of every level on three screens. The four
  ways of Q-049 are one word in it. Where the wished one has no room it takes the next that needs less, and then a card
  without its sentence; which one is asked of the sizes alone, so it does not change while the land glides.
- **The land makes room** (`scene.arrange`): the view asks how far all of it is off, flies there, may go a little beyond
  the land's edge for it, and comes back when the cell is let go. The buttons are placed for where the view goes to.
- **The buttons follow the block** in the same picture when a player moves the map. Moved so far that they would no
  longer stand at it, they go, and a tap on the block brings them back.
- **The trial table** plays the real rules on a few cells: this tower, the towers within four cells, one road, and a
  line of enemies as strong as those of the next wave. Who falls stands up again at once, so a blow larger than what was
  left is not counted. Run to its end twice, with the tower and without, it gives the three numbers of the card. Run for
  ever, with only the tower one looks at, it is the film of a last form, drawn by the same scene in pale figures. So what
  is shown before paying is what one gets, and nobody keeps a second set of numbers. All of it is asked about one wave:
  the next, or during a wave the one under way, and the sheet of the last forms says in words which. It lives in
  `rules/`, and each answer is kept until the wave or a neighbour changes. Those of a chosen cell are found one between
  two pictures, before they are asked; only the first card of one's own tower waits for its own.
- **A preview is no command.** It stays on one phone, never enters the state, and never goes through the room.

## 10. Together

*(rooms, td-coop)* The room is [ADR-0015](../decisions/0015-rooms-that-only-order.md): the server puts orders in a row,
each phone plays the row. In the game:

- **A turn is 100 ms, two steps.** An order takes effect when it comes back in a turn. Until then the cell shows the
  tower as a shadow, so the finger feels an answer at once.
- **The phone holds turns back a little** and learns how much from the network, so a late one does not stop the picture.
- **Coming back is playing the row**, unseen, from the last state the phone kept, else from the start. A large game of
  15 to 19 minutes takes 2 to 4 s from the start with the CPU 6 times slower, an endless one of 28 minutes 6 s. So the
  phone keeps its state after each wave `[A]`.
- **Leaving and coming back are in the row** like any order, so the land of who left turns common at the same step for
  all.
- **Every 5 seconds each phone sends its fingerprint.** If two differ, all play the row again; if they still differ, the
  game stops with a line that says so, and reports it.
- **Alone is the same code** with a row that comes from the game itself.

## 11. Speed

Budgets are in [the game's page](../product/games/hex-defense.md#budgets). `tools/measure.ts` opens the
first level and each of the sixteen lands with 40 towers and 150 enemies, whole and from where one plays, with the CPU
slowed six times, and writes draw calls, triangles and script time beside the budget; it fails when the calls of a
picture, or the triangles of the one that draws the shadows again, are more than a fifth over. Times are for a quiet
machine and never fail. It and `test/engines.ts` also fail on whatever the page complains of: a shader that does not
compile draws nothing and is only written to the console. The end-to-end tests read the console of the built game for
the same reason: it is not built as those pages are. It takes a picture of each land at each hour too, for a person
to look at. On a phone, the settings of the game say how many pictures a second the last wave had. The hub
opens a game in a frame and passes nothing on, so a switch in the address would never reach it.

What to do when a scene is too heavy, in this order: far meshes sooner, simpler enemies, fewer particles, no shadows,
fewer pixels; then smaller lands.

## 12. Tests

| What | How | When |
| --- | --- | --- |
| Rules, hexagons, levels, save, clock, camera | Unit tests | every commit |
| The same game as before | Whole games by bots with a known fingerprint, one for each level | every commit |
| The same game and the same maps everywhere | Those games and every sketch in Node (`test/known.test.ts`, `test/sketch.test.ts`), Chromium and WebKit (`test/engines.ts`, run by `pnpm conformance`) | every pull request |
| The land | Every land from the player's side without a hole, roads drawn as high as what stands and walks there, open to the right sides, and without a step; the cell under the finger however high (`test/world.test.ts`, `test/scene.test.ts`) | every commit |
| The camera | What fingers, wheel, keys and buttons do with the view, on hills too (`test/camera.test.ts`); the same in a real page, by touch, mouse and keys, on the largest land, in Chromium and WebKit (`test/looking.ts`, run by `pnpm conformance`); and what ties the view to the game: a pause, the end, models that come late, who has the keys (`test/wired.ts`, run by the same) | every commit; every pull request |
| The HUD | Every list on every glass of a list, from 320 × 568 to 1920 × 1000, in three sizes: nothing on another, nothing off the glass or under a notch, 44 px and more; how much it hides; words by 4.5 to 1 in each palette (`test/hud.test.ts`). In a real page: the pause, "back", the settings, that it rests, that it can be lost (`test/shown.ts`, run by `test/looking.ts`) | every commit; every pull request |
| Models | Each source has its credit and its fingerprint; baking again gives the same file (`test/models.test.ts`) | every commit |
| The cost of a picture | `tools/measure.ts`, run by `pnpm conformance` | every pull request |
| The parts of the page | The borders, a look for each level, room for the fullest picture (`test/borders.test.ts`, `test/scene.test.ts`) | every commit |
| The ways between screens | Which may begin while another is under way, for whom a land was made, what of the title stays, what who only hears it is told (`test/ways.test.ts`, `test/voyage.test.ts`, `test/veil.test.ts`, `test/living.test.ts`); in a real page also by who presses while a cloud opens (`test/travelling.ts`, run by `pnpm conformance`) | every commit; every pull request |
| A level or a HUD that is left leaves nothing | Ten times in Chromium and WebKit, counted at WebGL (`test/leaving.ts`, run by `test/engines.ts`) | every pull request |
| Balance | [The lab](#the-lab): each level by three kinds of bot at three strengths, against the targets of the game's page | by hand after a change of `content` or `rules` |
| What the lab wrote down | It is of these rules and meets the targets; the first level is won as often as it says; what a bot expects of a tower is what the tower does (`test/bots.test.ts`) | every commit |
| Networks | Two to four phones, simulated Wi-Fi, 4G, poor 4G, one that drops, one that is spoiled *(td-coop)* | a change of `rules` or `net` |
| Buttons at a cell | Every cell of every level on a phone upright, on its side, and a computer: nothing off the screen, nothing over another, 44 px and more, how much road in reach is hidden, every word within its place (`test/near.test.ts`). Built, raised, read about and sold by touch, mouse and keys, and how soon the card is there (`test/acting.ts`, run by `test/looking.ts`) | every commit; every pull request |
| What the card promises | What is told is what the game then does; more for a higher level, and frost counts for the cannon beside it; asking changes nothing (`test/trial.test.ts`); each last form is worth more than none in at least one row *(td-forms)* | a change of `content` or `rules` |
| Picture | Each level and hour, on a phone and a computer; touch by real touch events | every pull request, seen by a person |
| The platform's rules | Conformance and e2e, Chromium and WebKit | every pull request |
| A real phone | The owner plays; the pictures a second of the last wave go in the log | each stage of the plan |

### The lab

`pnpm --filter @toheplay/game-hex-defense balance` lets machines play every level of the game and nine trial lands
(`test/bench.ts`), and prints a table and the targets that are missed. `--write` plays the levels that are new or changed
since they were written down, puts each one's strength into its file and what was found into `test/balance.json`;
`--write --all` plays every level, which a change in how a bot judges asks for. `--quick` is a look of about a minute
while a level's waves take shape, and writes nothing. `--try 'shell.armour=16'` plays with other numbers and writes
nothing; `--only first,nga-ba` takes a few levels. To add a level: [the recipe](../guides/recipes/a-new-island.md).

- **One way of judging, three skills** (`bots/judge.ts`, `bots/player.ts`). A bot asks of every tower it could build or
  raise how much of the coming waves it would stop for its price, by the tables of `content/`. Good, ordinary and weak
  differ in how often they look, how far they misjudge, how many cells come to their mind, how much gold they forget and
  whether they sell a tower for a better one in its place. So a new tower or enemy needs no new plan, only its numbers;
  one that does something new needs a line in the judge.
- **The judge is held against the game:** for towers here and there, what it expects is in the middle within a third of
  what the game does, and never three times off. Without that the lab would measure the bot's mistakes.
- **A good player has practised.** It plays a few games leaning towards one kind or away from it, and keeps what went
  farthest; that is how it finds that frost and cannons are worth more together. In the lab of the last forms, and only
  there yet, it also practises when to finish one tower before the next (`bots/practice.ts`).
- **A last form is weighed like any other tower,** by its numbers, and corrected by what the card says of it on that
  cell (`bots/forms.ts`). The weak player does not read cards and takes what chance names.
- **What a form is worth** is asked by `tools/forms.ts`: how much more health the good player holds with that form alone
  than with none, over the levels and the lands; `--late` makes only the waves from the seventh on stronger, for a form
  comes when half the game is over.
- **"Dễ" and "Khó" are searched for each level** (`bots/strength.ts`): the most health at which the weak bot wins 85 of
  100, and what leaves the ordinary one 10 to 25. Where a half and one and a half do, the level's file says nothing. A
  strength set by hand (`BY_HAND` in `test/bench.ts`) is not searched, `--write` or not.
- **A tower that no level has yet** is opened in the lab for one run by `--open poison`. What poison takes, the judge
  counts once for an enemy however many towers give it, and spreads it unevenly over a crowd (`UNEVEN` in
  `bots/judge.ts`): half of everybody's health taken stops nobody. That one number decides how much the lab thinks of the
  tower, so what is said of it was measured with .5 and with .7.
- **How often a level is held does not say when it hurts.** `node tools/waves.ts` prints the lives the weak bot loses in
  each wave at "Dễ"; with `--stop 7` nothing is built from wave 7 on, as who feels safe does. Where the last wave then
  takes more than half without a boss, the waves before it do not tell of it.
- **No bot is tied to a person.** The ordinary one was set so that it wins the first level, as it was in December 2026,
  96 times of 100: the owner had played it then and found it good ("chơi ngon nha", it plays well). Everything else a
  bot says is a comparison.
- **What makes a player worse must weigh on every kind of tower alike.** The ordinary one forgets a third of its gold.
  Made worse by liking one kind too much instead, it won more often with bows alone than with everything, for with one
  kind there is nothing to like better: a fault of the measure, not of the towers.
- **What was written down knows what it was played with:** the version of the rules, and for each level a fingerprint of
  its land, waves and wish, the skills, and the numbers of those towers and enemies it has. A test fails once any of
  them has changed, and names the levels. So a new level, tower or enemy leaves the results of the others true. It does
  not see a change in how a bot judges.
- **The same seed is the same game,** on any worker and in any order, so two runs with different numbers differ by the
  numbers alone.

**Delivery** is the platform's: static files under a version that never changes, one image for all games, kept on the
device for playing offline; the room lives in the API, with the rest. **Watching** *(rooms, telemetry)*: the server logs
that a room opened, closed, lost a seat or found two copies apart, never who said what; errors and picture times of the
game wait for REQ-GAMES-013.

## 13. When something goes wrong

| What | The player sees | What the game does |
| --- | --- | --- |
| The phone takes the graphics memory back | "Đang lấy lại hình…", the game paused | draws again when it returns; after 5 seconds a button that opens the game again |
| No WebGL | One line, today's | nothing more |
| The HUD's layer cannot be had, or is lost | Plain buttons in its place | draws again when it returns |
| A save fails | One line, and play goes on | tries again at the next command |
| A save does not read | A new game; the lamps if they read | never repairs, never guesses |
| A model or sound does not load | A plain shape, or silence | tries again at the next level |
| The room does not answer | "Đang vào lại…"; the map waits | comes back by itself; after a minute offers to go on alone `[A]` |
| Two copies differ | A short stop | section 10 |
| An error in the code | One line and "Mở lại" | the save stays; reported once the platform has telemetry (REQ-GAMES-013) |

## 14. Settings, hits and tallies

**Settings.** What can be set is [on the game's page](../product/games/hex-defense.md#settings). One list, `SETTINGS` in
`client/settings/list.ts`: options, base, and whether it is kept for touch and mouse apart. The HUD and the store
read it, so a new setting is a line there, its words in both languages, which the type asks for, and one place that asks
`get(id)`. Only what does something is in it: now the palette, the size, the slower time and the picture; each
packet adds its own.

| Whose | Which value holds, the first that is there |
| --- | --- |
| A player's | this map → every map → what suits this device, never kept → the base |
| The game's | the map, if it locks it → what whoever opens the game chose → the map's own value → the base |

- **The rules get values, never settings:** `start(level, chosen)` puts the game's settings into the state once
  (`rules/options.ts`: last forms, how many of each, aims). A locked one ignores what is chosen, and a save in which it
  is otherwise is refused. `client/hud/rules.ts` asks for them; the choice is kept for each map in the settings, and
  `isFree` says that such a game gives no lamps. So they are in the save, in the first line of a room, and the same for
  all. A preference never enters the state or a room.
- **Where they are kept:** a player's in the save, at most 6 kB with every setting to come `[A]`. A game may keep
  nothing elsewhere, and saves travel, so the picture is kept once for touch and once for mouse: a weak phone does not
  make the computer's picture simple.
- **A value nobody knows any more** falls through to the next in the row, and stays in the save: another device may have
  a newer game that knows it.

**Hits.** One event for each enemy that is struck: which one, by which kind of tower, whether ice broke, whether armour
took more than half, how much was lost, what brittle ice added, by which tower and player, and whether it fell. Sound,
sparks, numbers and tallies read the same event.

- **Numbers are only picture.** One instanced mesh, digits from one image, room for 96, the oldest gives way. Hits on
  one enemy within 0.45 s add up. Reduced motion keeps them still.
- **Figures come after the first picture:** `client/counting.ts` stands in for them and asks for `client/counted.ts`,
  which has the numbers, the meter and the list. Without that file the game goes on without figures. A thing of the HUD
  with the face `lent` brings the function that draws it.
- **Tallies are part of the state:** for each wave and player what each kind of tower dealt, how many fell, how long
  enemies were held, what brittle added; for each tower this wave and all. What was dealt on a friend's land comes with
  *td-coop*. Whole numbers; 40 towers and 12 waves are 4 kB. So the save keeps them and all phones agree. A trial by
  machines plays without them (`isTallied`).
- **Per second is computed where it is shown,** from the tallies: over the last 5 seconds while a wave runs, over the
  whole wave after it. It is never in the state.
- **The rules never read a tally.** No gold, lamp or achievement comes from one.

## 15. Where a new thing goes

**Sideways** is more of what there is; **in depth** is a new way to behave.

| New | One adds | Code changes |
| --- | --- | --- |
| Level, land, season of waves | a pack | none |
| Numbers of a tower or an enemy | the table; every level is played by machines again | none |
| Setting | a line in `SETTINGS`, one place that asks for it | a line |
| Tower, enemy or last form with known deeds | a record, a look, its words | no rule; the type asks for the look |
| Deed: a new way to shoot, a boss's trick | one function in the step, an event, its look and sound | `rules`, `scene`; a new version of the rules |
| Way to play: endless, a challenge | how it starts and when it ends | `rules/` a file, `ui` a screen |
| Reading of a game: another chart, a replay | something that reads state, events or the row | `ui` only |
| Tool for making | a page over the same four parts | its own page |
| Another game with packs | its own `check` | nothing in the platform |

**What keeps this true:** the rules know no tower by name outside their table; the scene and panels draw lists; nothing
reads another part's insides (section 1); and a test plays every pack.

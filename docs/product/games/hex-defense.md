---
id: GAME-hex-defense
title: Thủ Thành / Hex Defense
status: draft
date: 2026-12-28
sources:
  - docs/research/2026-12-28-tower-defense.md
  - docs/research/2026-12-28-co-op-zones.md
  - docs/research/2026-12-28-hex-defense-deep-dive.md
  - docs/plans/p3-mvp/packets/td-slice.md
---

# Thủ Thành / Hex Defense

- **Game id:** `hex-defense`
- **Ages:** not set
- **Themes:** both

The whole game, built or not. Each part has a tier (MVP, NEXT, LATER, IDEA); what is built is only in the
[plan](../../plans/p3-mvp/plan.md#m9--the-tower-defense-alone). `[A]` marks the master's proposal, for the owner to
change; the larger choices are Q-034 to Q-038 in the [questions](../../questions.md). How the game is made is in [its
architecture](../../architecture/hex-defense.md), and what was tried in the [deep
dive](../../research/2026-12-28-hex-defense-deep-dive.md).

## Pitch

A small land of hexagons seen from above. Enemies walk the road to the keep; towers beside it stop them, and at night
they strike with full force only where a lamp burns. Alone, or with friends around one keep. A look of its own, without
Tò He's brand (owner, 2026-12-28: "giữ trung lập, kệ tohe brand đi"; REQ-GAMES-020).

## What it must be `[A]`

1. **Read at a glance.** One look tells what comes, from where, and what each tower does.
2. **Light is a rule, not a decoration.** What looks lit is lit. It is the one thing this game should be known by, and
   level 3 has to prove it is fun ([Q-035](../../questions.md#q-035-is-light-a-rule-of-thủ-thành)).
3. **Calm.** Nothing counts down, nothing is for sale, nothing is lost by staying away. Orders are taken while the game
   stands still.
4. **Friends carry each other.** A strong player can help in a friend's land, not only in their own.
5. **One new thing at a time.** Each level brings one new idea, and says it in one line on the map, never in slides.

## A game, from start to end

| State | What the player sees | Goes to |
| --- | --- | --- |
| Levels | The levels with the lamps won in each; "Một mình" and "Cùng bạn" | Ready |
| Ready | The map, the coming wave and what it is good at, the button that starts it | Wave, Levels |
| Wave | The fight; building goes on; pause and speed | Ready, Won, Lost |
| Paused | The map stands still; looking, building and selling still work | where it was |
| Won, Lost | The lamps won, who got through, and what would have stopped them | the same level, the next one, Levels |

- The first opening goes straight to Ready on level 1: no title screen, no name to give (vision, "play first").
- A game left in the middle opens again at the very step it was left. Leaving a level never loses the lamps won.

## Rules

MVP, unless a line says otherwise.

- **The map** is hexagons (owner, 2026-12-28: "định rõ từ đầu luôn là 1 ô ta sẽ làm hình lục giác"). Towers go on grass;
  the road, trees and rocks take none.
- **The road is fixed** (owner, 2026-12-28: "cố định cho MVP"). A level may have two gates whose roads join, or a road
  that splits. Open ground, where towers make the road, is LATER
  ([Q-038](../../questions.md#q-038-does-thủ-thành-get-open-ground-where-towers-make-the-road)).
- **A wave starts when the player says so.** Nothing counts down, and starting early pays nothing.
- **Towers have three levels.** Selling gives back 70% of what was spent; all of it before the next wave starts, so a
  wrong tap costs nothing `[A]`.
- **Money** comes from each enemy that falls and from each wave cleared. There is no interest and no other currency.
- **Lives:** 20. A level is won after its last wave, lost at 0.
- **Aim:** each tower takes the enemy nearest to the keep; frost first takes one that is not slowed yet. A choice of aim
  for each tower is LATER.
- **A hit** does its damage, times what the pair adds, times the light, less the armour, and never less than 1. In whole
  numbers.
- Every number is in `games/hex-defense/content/`. The lab below decides them, not this page.

### Towers

| Tower | What it does | Best against | Tier |
| --- | --- | --- | --- |
| **Cung** (bow) | Fast, one enemy | runners | MVP |
| **Pháo** (cannon) | Slow, a group; 60% more on an enemy slowed by frost `[A]` | crowds; brutes, with frost | MVP |
| **Băng** (frost) | Slows a group to half its speed | what is fast | MVP |
| **Đèn** (lamp) | Does not shoot; lights two cells around it, almost three at level 2 `[A]` | the dark, ghosts | MVP, if [Q-035](../../questions.md#q-035-is-light-a-rule-of-thủ-thành) says so |
| **Độc** (poison) | One enemy loses health for a while; armour does not help it `[A]` | shells, brutes | MVP |
| **Chuông** (bell) | Does not shoot; the towers beside it shoot faster `[A]` | – | NEXT |
| A choice of two at level 3, for each tower | | | LATER |
| Nỏ lớn (ballista) | One shot through a whole line | long roads | IDEA |

Six buttons are as many as a phone's row holds, and as many as one looks at without searching `[A]`. No soldiers that
block the road: they hide the enemies and need orders of their own `[A]`.

### Enemies

| Enemy | What it does | Asks for | Tier |
| --- | --- | --- | --- |
| Walker | Nothing special | any tower | MVP |
| Runner | Fast, weak | bows, frost | MVP |
| Brute | Slow, strong; costs 3 lives | frost with cannons, poison | MVP |
| Shell | Armour takes a part off every hit | cannons, poison | MVP |
| Ghost | Can be hit only in the light `[A]` | lamps | MVP, with Q-035 |
| The one at the end | One large enemy closes the last level `[A]` | everything | MVP |
| Healer; one that splits in two | | | NEXT |

An enemy differs by its shape and size first, then by its colour, so it is known at 25 px and without colours. None
flies: a road that some ignore is harder to read `[A]`.

### Light

MVP, if the owner says yes ([Q-035](../../questions.md#q-035-is-light-a-rule-of-thủ-thành)). All numbers `[A]`, tried
with bots.

- **Only at night.** An enemy outside the light takes 70% of each hit. By day and at dusk everything is lit.
- **Light comes from** lamps and the keep. A tower lights its own cell and no more.
- **The picture tells the truth:** the ground is dark exactly where the rule says so. Choosing a lamp shows the cells it
  will light before it is paid for. An enemy in the dark keeps its eyes and its bar, and the bar is hollow, so colour is
  not the only sign.
- **The hour belongs to the level**, not to the hub's theme: the dark theme changes the frame, no longer the map. A wave
  before night falls, the panel says so.

### Levels

MVP: eight, each 8 to 12 waves and 5 to 10 minutes (owner, 2026-12-28: "5-20p đều hợp lý"). Names and order are `[A]`;
`td-content` settles them.

| # | Level | Hour | The one new thing |
| --- | --- | --- | --- |
| 1 | Đường làng | day | build, raise, sell; bows and cannons |
| 2 | Khúc cua | day to dusk | runners, frost, and cannons that break ice |
| 3 | Đồng tối | night | lamps |
| 4 | Hai cổng | dusk | two gates whose roads join |
| 5 | Đồi đá | day | shells, few free cells, poison |
| 6 | Nghĩa địa | night | ghosts |
| 7 | Tuyết đêm | dusk to night, snow | a road that splits |
| 8 | Đêm dài | day to night | everything, and the one at the end |

A level opens when the one before is won. Towers come with their level and stay; none is bought.

### What brings one back

- **Lamps**, one to three for each level: the keep held; 15 lives left; none lost `[A]`. MVP.
- **Challenges** (NEXT): a level again under one condition, such as "no bows" or "night from the first wave, at 50%".
  One more lamp.
- **Endless** (NEXT): waves grow from a seed until the keep falls; the best is kept on the device.
- **Together** (NEXT): below.
- A map for each day (IDEA) would count days, never days in a row (Q-002).

### Balance

A level goes in when bots with 360 random plans say `[A]`:

| | Target |
| --- | --- |
| Plans with one kind of tower, from level 2 on | never win |
| Plans with every kind the level offers | win 60 to 85 times of 100 |
| Wins without losing a life | at most 30 of 100 |
| Lives left in the middle win | 13 to 18 of 20 |
| Every kind of tower | is in at least 40, and none in more than 90, of 100 wins |

Bots compare; people decide. A level is done when someone has lost it once and wanted to try again.

## Camera

MVP. The owner chose 52° ([Q-032](../../questions.md#q-032-which-picture-and-camera-does-thủ-thành-take)).

- **The whole map first.** Two fingers, or the wheel, bring it up to 2.4 times nearer; one finger moves it only then. It
  never leaves the map.
- **A gesture never builds.** A finger that moved 8 px chose nothing.
- **A cell narrower than 36 px is not for tapping:** a tap there brings the camera nearer.
- **It does not turn by hand** `[A]`: a map is drawn for one side, and a tower in front would hide the one behind. In
  co-op each player has their own side.
- **By itself it moves only for seconds:** at the start of a level, for the one at the end, at a win or a loss. Any
  touch ends it; with reduced motion there is none.

## Screens

| Screen | On it, most important first |
| --- | --- |
| Levels | The next level to play; lamps won; levels still closed, with what opens them |
| Playing | Lives, gold, wave; the map; one panel at the bottom, which is one of the next three |
| – the coming wave | Each kind of enemy with its picture, how many, and one line on what it is good at; the button that starts |
| – building | Six towers with picture and price, those too dear dimmed; one line on the chosen one; its reach on the map; "Xây" and "Thôi" |
| – a tower | Its level, what the next one adds, its price; what selling gives |
| Result | Won or lost; lamps; who got through and what stops them; the next step |
| Together | [Below](#together) |

- **On a computer** the panel stands at the right and the map takes the rest.
- **No minimap:** zooming out shows more on the same map.
- **Settings of the game's own:** how loud the music is, and a simpler picture, with the pictures a second of the last
  wave beside it `[A]`. Sound, vibration, theme and language are the platform's.
- **The first level teaches by doing:** one line at a time, on the map, gone when it is done. No slides.

| | Touch | Mouse | Keys |
| --- | --- | --- | --- |
| Choose a cell | tap | click | arrows |
| Build | the tower, then "Xây" | the same | 1 to 6, Enter |
| Let go | tap it again, or "Thôi" | the same | Esc |
| Start the wave | the button | the button | space |
| Pause, speed | the buttons | the buttons | P, F |
| Nearer, farther, move | two fingers, one finger | wheel, drag | + and −, Shift with arrows |

**For everyone:** touch targets of 44 px and more; nothing told by colour alone; text at 4.5:1; reduced motion; every
order from the keyboard; what happens is said in words for a screen reader.

## Picture

The owner's choice, 2026-12-28 ([Q-032](../../questions.md#q-032-which-picture-and-camera-does-thủ-thành-take)): the
night with lamps, kept by day and in variants.

- **One style, many hours:** deep colours, long shadows, and lamps that light the stone and the road. An hour is one
  value in each paint and two lights; the shapes stay the same. Snow comes with its level.
- **Models** come from one family, whoever makes them, and pass through the hour's one rule of colour, so all stand in
  the same light. Whose they are is [Q-036](../../questions.md#q-036-whose-models-does-thủ-thành-use).
- **Movement says what happens** (MVP): enemies walk and fall, a bow and a cannon recoil, a slowed enemy wears ice, a
  tower rises when built. Small, short, and still with reduced motion.
- **The frame** around the map is dark in every hour, with the lamps' amber for the button that goes on.

## Sound

MVP; all of it off with the platform's one switch.

| When | Sound |
| --- | --- |
| A tower shoots, a hit lands | One of three takes for each kind, quiet; many at once are heard as a few |
| An enemy falls, one gets through | Soft; low and clear |
| Build, raise, sell, refused | Short, each its own |
| Wave starts, is cleared; night falls; won, lost | A few notes each |
| Behind it | One quiet loop for each hour, wind and crickets by night; music and effects have their own volume |

Nothing is said by sound alone.

## Together

NEXT, REQ-GAMES-019. The rules are the owner's and
[Q-033](../../questions.md#q-033-by-which-rules-do-two-or-three-hold-the-keep-together)'s; the room is
[ADR-0015](../../decisions/0015-rooms-that-only-order.md); for how many is
[Q-037](../../questions.md#q-037-two-to-three-players-or-up-to-four).

| | |
| --- | --- |
| Land | One each, the same shape, two gates each, all roads to one keep |
| Money | Each their own, from the kills of their own towers and from each wave. No gifts at first |
| The ring around the keep | Anyone builds there, with their own money |
| In a friend's land | Up to 3 towers of mine; they stay mine |
| Lives | Shared, 20 for each player |
| Starting a wave, speed | When all say ready; the slowest speed asked for |
| Pause | Anyone, for all; the panel says who `[A]` |
| Someone drops | Their gates close after the wave, their towers go on; they come back into the same land |
| Whose is it | The colour of the base and flag, and a sign besides |
| Talking | Three set words, "Cần giúp", "Nhìn đây", "Tuyệt!", shown where they are meant. No free text (vision) |

- **Coming in** `[A]`: "Cùng bạn" opens a room and gives a link and a short code; a friend who is in Tò He opens it and
  sits down. No strangers, no waiting list.
- **What each sees:** their own land at the bottom, the keep in the middle, friends at the upper sides. A tap on a
  friend's name goes to their land; one button shows all.
- **The level's numbers follow how many play**, by the same lab with a bot for each.

## Budgets

Target `[A]`, and what was measured on 2026-12-28.

| | Target | Today | With free models |
| --- | --- | --- | --- |
| Script | 220 kB gz | 174 | 209 |
| Models | 300 kB gz | in the script | 127 for buildings, 74 to 155 for monsters |
| Sound | 1.5 MB | none | – |
| Fonts | 70 kB | 67 | 67 |
| Draw calls | 60 | about 30 | 26 to 31 |
| Triangles, 3 players and 150 enemies | 350,000 | – | 738,000: enemies must be simpler |
| Script time of a picture, CPU 6 times slower, 95% | 30 ms | 23 | 25 alone; three players: 29 with 46 enemies, 37 with 150 |
| Pictures a second on the reference weak phone (Galaxy A55) | 60, never under 30 | **not measured** | **not measured** |
| Save | 16 of 64 KiB | about 5 kB | – |
| Narrowest cell to tap, 360 px phone | 40 px | 44 | 41 on one's own land |

## Not in this game

Ads, energy, purchases, a second currency, rewards for coming back each day in a row, play against each other, free
text, a race to tap fast.

## Requirements

REQ-GAMES-018, REQ-GAMES-019, REQ-GAMES-020, REQ-GAMES-017, REQ-GAMES-012.

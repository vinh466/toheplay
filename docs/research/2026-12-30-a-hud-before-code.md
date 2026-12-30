---
id: RES-2026-12-30-a-hud-before-code
title: What had to be known before the HUD of Thủ Thành is built
status: draft
date: 2026-12-30
sources:
  - docs/research/2026-12-30-a-hud-of-its-own.md
  - docs/architecture/contracts/game-contract.md
  - docs/product/games/hex-defense.md
---

# What had to be known before the HUD of Thủ Thành is built

- **Depth:** R3. Small pages made for one question each, and the page of [the first
  round](2026-12-30-a-hud-of-its-own.md) made again on the game as it is after `td-balance`; nothing of it is in the
  product. **Tried** was run here, in Chromium 159 and WebKit 27.2 on Linux; `[A]` is the master's opinion.
- **Asked for:** the owner, 2026-12-30, with the numbers of a phone: "bạn review đi nếu ổn thì chuyển sang research
  thiết kế HUD trước khi code" (review them; if they are fine, go on to researching and designing the HUD before any
  code).

**In one line** `[A]`: the phone has room for the HUD; a game that hangs was never saved by the hub's bar, so the bar
can go once "back" is settled; and the HUD must take its size from the glass, or on the owner's own phone it is a third
too small.

**Not known:** where the "back" of a real phone goes when a game in a frame has the screen, how much of the phone's
strength the HUD takes, and what an iPhone does in both. One page measures the first two on the owner's phone.

## 1. The phone

The owner's Galaxy A55 on Samsung Internet 31, the reference weak phone, drew the valley (658 cells, 40 towers, 150
enemies, by day) for 20 minutes, 72 rounds of four legs.

| | Middle | The worst |
| --- | --- | --- |
| Pictures a second, but for two gaps (below) | 60 | 56, on the very first leg |
| The slowest twentieth of the pictures | 17 ms | 17 ms |
| Script of a picture | 4.5 ms for the whole land, 3.2 near | 4.9 ms |
| To make the land, models read | 220 ms | 317 ms |

- **Warmth changes nothing:** the script of the last five minutes took no longer than that of the first five.
- **Two legs say 0 and 11 pictures a second, and neither is slow drawing.** Each has one single gap, of 17 seconds and
  of 3 to 16, with 60 before and after it. The page stood still. The likely cause is the phone's (the glass went dark, a
  notice, a touch) `[A]`; the page does not write down when it is hidden, and should.
- **Our stand-in is too harsh:** a computer slowed six times takes 14.7 ms for a picture of this land; the phone 4.5.
- **What it does not say:** how much is left, for a screen shows 60 at most; night, snow, sound and effects; a land for
  friends; a weaker phone; an iPhone.

## 2. A game that hangs

The first round asked for a way out of a game that is ready and then hangs, before the hub's bar may go. Tried with a
hub and a game on two origins of one site, as ours are, the game busy for four seconds:

| | A click on the hub's button is heard after |
| --- | --- |
| Chromium, as we serve now | 4.1 s |
| WebKit, as we serve now | 4.1 s |
| Chromium, both pages sent with `Origin-Agent-Cluster: ?1` | 0.4 s |
| The same without a process for each site, as phones with little memory | 4.1 s |

- **So the bar is no way out of a hang today either:** hub and game share one thread, and the bar stands as still as the
  game. The browser's own message, or closing the app, ends it, with a bar or without.
- **What the bar does save is a game that lives but is broken:** a black picture, a button that throws. There the hub is
  awake, and "back" can call it: if the game does not answer, the hub shows its bar.
- The header costs one line at the hub and the games host, and helps on computers. It is left for later `[A]`.

## 3. Back, Esc and the notch

- **Back:** a hub that keeps one spare entry in the history hears "back" first, in both engines, and can ask the game.
  Browsers skip entries made without a touch, to keep pages from trapping people; whether a touch inside the frame
  counts on a phone was not tried.
- **Esc and the phone's back inside the frame:** a game in our sandbox may use `CloseWatcher`; with a panel open, Esc
  closed it, in both engines. Browsers have it in all current versions only [since this
  month](https://developer.mozilla.org/en-US/docs/Web/API/CloseWatcher), so it can help and not carry.
- **The notch:** in Chromium a page in the frame reads the same insets as the hub. In WebKit it could not be tried, and
  no source was found that says so. The hub knows them in any case and can tell the game.

## 4. How large

The owner's phone is set to show much: 640 points across, where the same glass usually has 412. Everything of the first
trial was drawn in points, so there it stood at 64% of its size, and the buttons at 6.9% of the width instead of 10.7%.

- **One measure for all that a finger touches** `[A]`: the shorter side of the screen divided by 400, from 1 to 1.6;
  1.25 on tablets; by the height on a computer. With it the owner's phone and a usual one show the same picture.
- **The land's cells need it too.** The camera opens at cells of 54 points and lets a finger choose from 30; on that
  phone both are as small as the buttons were.
- **A player can still change it:** small, by itself, large.
- **Nothing one can press is under 44 points** on any of the five screens tried. In the first trial the camera's buttons
  were 40.

## 5. Room for what comes

Bosses, friends, the meter and long games will all want a place. All of them at once, pretended:

| Screen, in points | The HUD hides, before a wave | With all of it | The page as it is now |
| --- | --- | --- | --- |
| The owner's 640 × 1186, and 412 × 763 | 18% | 25% | 30% (412 × 800) |
| 360 × 640 | 21% | 30% | – |
| 844 × 390, on its side | 15% | 22% | – |

- **Six places, each with one kind of thing** `[A]`: upper left what the keep has, below it the waves, then the boss;
  upper right time (speed, pause); the left edge people and the meter; the right edge the camera; the lower edge what is
  next; and at a chosen cell what one can do there. A new thing goes into a place, not wherever there is room.
- **Of a long game the string shows ten waves** around the present one, with the count beside it.
- **No text under 12 points,** and a picture instead of a word where it would be smaller.

## 6. A layer of its own

- **Drawn in a picture of its own over the land, the HUD looks the same:** no dot differs. Then a number that changes
  does not draw the land again, and a weak phone may draw the land coarser while letters stay sharp. It costs a second
  context of the graphics card, and what the browser needs to lay one over the other.
- **Which is cheaper on a phone is for the phone to say.** This computer draws in software. `[A]` Its own, unless the
  phone says otherwise.

## 7. How much script

| Part of the game's 211 kB (gzip) | About |
| --- | --- |
| Three.js | 175 kB |
| The scene | 12 kB |
| The panels in HTML, which the HUD replaces in part | 4 kB |
| Everything else | 20 kB |

The HUD's kit alone is 7 kB. So it fits into 220 kB with what one meets first, a game under way; the title, the islands,
settings and the result come as a second file, asked for once the first picture stands `[A]`.

## 8. A soft look

The owner found the trial smooth and its look old, and saw something laid over what they pressed.

- **The overlay was the browser's:** a phone paints a coloured box over any button one touches, and the unseen buttons
  were touched. The page switches it off; in the pause it had covered the whole screen, since the ground is a button
  there `[A]`.
- **Old was** the bevel, the pale rim, the thick edge and a serif title. The trial was made again with round corners,
  soft shadows and Nunito, chosen among eight free typefaces with Vietnamese by the game's own words.
- **Round is cheaper than bevelled:** one square for a shape instead of a mesh. The HUD with everything on is built in
  1.5 to 2.5 ms instead of 3.4 to 4.1, on this computer.
- **Three palettes** on the same shapes. White stands out best on every ground, and bright violet comes close to the
  colour of the keep's roof.

## 9. What to choose

[ADR-0018](../decisions/0018-a-game-may-hold-the-whole-screen.md) and
[Q-066](../questions.md#q-066-what-does-the-phones-back-do-in-a-game) to
[Q-068](../questions.md#q-068-where-does-each-thing-of-the-hud-stand); all answered, and
[Q-069](../questions.md#q-069-which-look-does-the-hud-take) after them.

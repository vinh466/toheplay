---
id: RES-2026-12-30-a-hud-of-its-own
title: A HUD that is wholly the tower defense's own, from the way in to the way out
status: draft
date: 2026-12-30
sources:
  - docs/product/games/hex-defense.md
  - docs/architecture/contracts/game-contract.md
  - docs/architecture/look.md
  - docs/research/2026-12-29-acting-on-a-cell-and-last-forms.md
---

# A HUD that is wholly the tower defense's own, from the way in to the way out

- **Depth:** R3. A page that can be played, made in a scratch folder from the game as it was at `td-camera`; nothing of
  it is in the product. **Tried** was run here; **read** is from the page it links to; `[A]` is the master's opinion.
- **Asked for:** the owner, 2026-12-30, in chat: "tôi muốn HUD sẽ hoàn toàn do game và phù hợp với game nhé, tôi thấy
  hiện tại đang dùng header k ổn, hãy thiết kế 1 hệ thống HUD đầy đủ, sau khi vào game từ hub thì toàn bộ flow sẽ do
  game kiểm soát và tạo cho user trải nghiệm 1 game đồng nhất vòng đời HUD hệ thống trọn vẹn luôn (lựa chọn render toàn
  bộ vẽ bằng therejs luôn cho game đồng nhất cũng đc (mở rộng sáng tạo tốt luôn))" (I want the HUD to be wholly the
  game's and to fit the game; the header used now is not right; design a complete HUD system; after one enters from the
  hub the whole flow is controlled by the game and gives one consistent experience, the HUD's whole life cycle; drawing
  all of it with Three.js is also fine, and leaves much room for ideas).

**In one line** `[A]`: one world that is never left, a HUD made of the map's own hexagons and lit by the map's own hour,
drawn by Three.js over real, invisible buttons; and a hub that steps aside until the game says "leave".

**Not known:** no real phone, no person. Whether the string of wave tiles is understood without a word, and how warm a
phone gets, only the owner's hand can say.

## 1. What is wrong now

- **Two layers of two makers.** The hub draws a bar of 48 px (back, title, sound); under it the game draws a row of
  numbers and a panel that is always open. On a phone of 412 × 800 the three take 242 px, 30% of the height.
- **They look like a web page over a game:** flat boxes, the hub's colours in the hub's theme, while the land below has
  an hour, a light and shadows.
- **There is no beginning and no end.** One falls into level 1, and the only way out is the hub's.
- **The contract has no words for it.** A game cannot ask for the whole screen, cannot say that the player wants to
  leave, and cannot turn the sound off for the hub to remember.

## 2. What others do

- A HUD can live in the world, in its space, as an effect on the picture, or as a layer over it
  ([Toptal, on game UI](https://www.toptal.com/designers/gui/game-ui), after Fagerholt and Lorentzon). The nearer to the
  world, the less it breaks the feeling of being there; the layer is the clearest for numbers. Read.
- [Thronefall](https://www.gamedeveloper.com/design/mastering-minimalism-and-layering-complexity-with-strategy-game-thronefall)
  puts building into the world and leaves almost no menu. Read.
- `[A]` For this game: what belongs to a place (building, raising, reach, gold from a fallen enemy) lives at that place;
  what belongs to the whole game (lives, gold, waves) is a small layer; and the layer is made of the same stuff as the
  land.

## 3. The design

**One rule for the eye** `[A]`: amber is what to do next, and there is one amber thing at a time, like a lit window.
Everything else is slate, as the roofs of the towers, with a rim of stone. All of it takes the light of the hour.

| Step | What the player sees | Goes to |
| --- | --- | --- |
| Thắp đèn (loading) | The keep in the dark, its windows lit one by one as files arrive | Title |
| Mở đầu (title) | The keep near by, the name on hexagon tiles, "Chơi tiếp" with the land and the wave | Play, the islands, settings, leave |
| Quần đảo (levels) | The sixteen lands as islands in one sea; an island is lighter the more lamps it has, closed ones lie in the dark | dives into the island |
| Sẵn sàng (ready) | Lives and gold, the string of waves coloured by their hour, the coming wave with its enemies, "Thổi tù và" (blow the horn) | Wave |
| Trận (wave) | The panel goes down; gold flies from a fallen enemy into the purse | Ready, pause, the end |
| A chosen cell | [As settled](../product/games/hex-defense.md#acting-on-a-cell): tiles above and below, now with the real model of the tower on each | where it was |
| Tạm dừng (pause) | A honeycomb, "Tiếp tục" in the middle; a touch outside clears it, and one looks and builds with time standing | where it was |
| Kết quả (the end) | Won: the lamps light one after the other. Lost: who got through, and what stops them | next, again, islands |
| Rời game (leave) | "Đã lưu" (saved), then the hub's shelf | the hub |

- **On its side and on a computer** it is the same set; only the places change: the coming wave stands in the lower
  right corner, so it covers no land.
- **Not in the spec so far, only an idea:** "Sổ tay", a book of the enemies and towers one has met. It is drawn as a
  tile that is off.

## 4. How it is drawn

| | Three.js over real buttons `[A]` | HTML and CSS, dressed up | Three.js alone |
| --- | --- | --- | --- |
| The hour's light, real models in a button | yes | no | yes |
| Keys, focus, screen reader, tests that press by name | as a web page | as a web page | all to be made again |
| Text | sharp only at the screen's full resolution | always sharp | as the first |
| Cost of a picture | 6 to 8 draw calls, 312 to 3,100 triangles | the browser's | the same as the first |

- **Libraries, read and not taken:** [`@pmndrs/uikit`](https://pmndrs.github.io/uikit/docs/getting-started/vanilla)
  brings a layout engine and its own letters; its fonts lack Vietnamese and there are no real buttons under it.
  [HTML-in-Canvas](https://www.infoq.com/news/2026/12/chrome-html-in-canvas) does what one would want, but only in
  Chrome 157 and later.
- **Letters** are drawn once by the browser into a picture and used from there, so every Vietnamese mark is right.

## 5. What was tried and measured

- **The whole cycle was played** by touch and mouse in Chromium and by touch in WebKit: title, islands, build, wave,
  pause, settings, back, leave; 360 × 740, 390 × 844 and 1280 × 760. No error on the page.
- **Building the HUD costs 5 to 12 ms,** and drawing it 4 to 9, with the CPU six times slower, the middle of 60
  pictures. The computer was busy with other work, so the numbers are rather too high. Still: **it must be built only
  when something changes,** not for every picture.
- **Size:** the kit is about 10 kB gzip, part of which the game has already; the letters for titles (Philosopher, OFL)
  are 29 kB with Vietnamese. The game uses 214 of its 220 kB of script and 67 of 70 kB of fonts. So the screens around
  the game must be loaded apart, or the budgets asked about again.
- **Pretend in the trial:** the lamps won, the wave under "Chơi tiếp", and the numbers on the screen after a loss.

## 6. What the hub and the contract would need

`[A]`, a T3 change with its own ADR, only once the owner has chosen
([Q-060](../questions.md#q-060-who-holds-the-screen-while-a-game-is-played)):

| Needed | How |
| --- | --- |
| The game asks for the whole screen | an optional field of the manifest; without it a game has the bar as today |
| Until the game is ready, and when it fails | the hub shows its own screen with its own way back, as today |
| The player leaves | a message from the game, `leave`; the hub goes to the shelf |
| Sound off from inside the game | a message from the game; the hub keeps the setting and answers with `settings`, as for its own switch |
| Notch and home bar | the hub gives their sizes to the game; whether a frame can read them by itself was not tried |

**One hole to close first:** a game that is ready and then hangs can no longer show a way out. The device's own back
still works in a browser; in the installed app on an iPhone that was not tried. The packet must find a way before the
bar goes. **Tried since:** the bar never was a way out of a hang ([the second
round](2026-12-30-a-hud-before-code.md#2-a-game-that-hangs)).

## 7. What to choose

[Q-060](../questions.md#q-060-who-holds-the-screen-while-a-game-is-played) to
[Q-065](../questions.md#q-065-what-does-the-pause-look-like). None of them holds up `td-balance`. The
owner took the first option of each on 2026-12-30.

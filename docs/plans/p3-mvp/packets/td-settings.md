# Packet td-settings: one list of settings, by player and by map

- **Milestone:** M9 of the [P3 plan](../plan.md); REQ-GAMES-028.
- **Tier:** T2. Decided: [Q-049 to Q-054](../../../questions.md#q-049-where-do-the-actions-of-a-chosen-cell-stand),
  [Q-055](../../../questions.md#q-055-does-a-game-with-other-rules-than-the-maps-give-lamps).
- **Worker:** the master builds; a `reviewer` at effort high reads the change `[A]`.
- **Depends on:** `td-levels` (a level says its rules), `td-parts` (the panels stand apart).
- **Asked:** the owner, 2026-12-29: "các lựa chọn A B C D E F bạn suy nghĩ cho thành dạng có thể setting config thoe
  user theo map tùy đc nha" (make the choices A to F into settings, by player and by map); and the same day: "ok xong
  thì merge rồi làm tiếp td-settings nhé" (when it is done, merge, then go on with td-settings).

## Goal

A choice the owner or a player may want otherwise is a line in one list. Who sets it, what holds now and why can always
be said.

## Read first

[Settings](../../../product/games/hex-defense.md#settings); [how they are
built](../../../architecture/hex-defense.md#14-settings-hits-and-tallies).

## Decisions

| # | Point | Proposal `[A]` |
| --- | --- | --- |
| S1 | One list | Name, whose, options, base. The drawer, the store and the start of a game read it. |
| S2 | Two kinds | What changes how a game turns out goes into the state once, at the start. Everything else never enters it. |
| S3 | Where kept | All in the save. The design had the picture on the device only, but a game may keep nothing outside `save()` ([Game Contract §11](../../../architecture/contracts/game-contract.md#11-a-game-must-and-must-not-protocol-1)), and saves travel between devices. So the picture, and later the music, is kept once for touch and once for mouse: a weak phone does not make the computer's picture simple. |
| S4 | Only what does something | Two lines now: the picture, fine or simple; and whether time slows while one reads. Each later packet adds its own: music `game-sound`, numbers and meter `td-numbers`, where buttons stand, touches and the card `td-act`. A setting that does nothing is not shown. |
| S5 | The game's own | With `td-forms`, which brings the first three: last forms, how many of each, the aim. Then a level says what holds and what is locked, and the start puts it into the state. Now it would be a form that nothing reads. |
| S6 | "Only this map" | One switch in the drawer: what is changed next holds for every map or for this one. Choosing for every map also lets go of this map's own value, or the choice would seem to do nothing. A setting with a value of this map's own says so. |
| S7 | Simple picture | No shadows, and at most 1.5 dots for each point of the screen. Far shapes and fewer particles come with what they thin out; choosing by itself with `td-feel`, which measures. |
| S8 | Reading | While a cell is chosen or the drawer is open during a wave, time runs at a fifth, and a line on the map says so. The clock's own affair: the same game, only later. |
| S9 | The drawer | The browser's own dialog: it holds the focus, closes with Esc and gives the focus back. From below on a phone upright, else from the right. Its head stays in sight. |
| S10 | Left out | Settings of the platform; sharing one's settings; a profile of settings. |

## Paths you may change

`games/hex-defense/` (`client/`, `test/`; not `rules/`, `content/`), `apps/play/e2e`,
`docs/product/games/hex-defense.md`, `docs/architecture/hex-defense.md`, the packet `td-forms`, this packet, the plan
and its log.

## Done when

- Every line of the player's table of precedence is a test, a value nobody knows any more among them. The line "what
  suits this device" comes with `td-feel`.
- **A preference never changes a game:** `rules/` and `content/` cannot import the settings, by the test of the borders;
  and the one setting that touches the clock ends the same orders with the same fingerprint, at every speed.
- "Only this map" does not reach another map; closing and opening keeps both; "Về như cũ" clears both.
- The drawer by touch at 360 × 780, by keyboard at 780 × 360 and by mouse at 1280 × 800, in Chromium and WebKit: nothing
  cut off, and the button that closes it stays free (in the trial the drawer covered it on a phone on its side). Inside
  the hub a phone on its side never gets there: the hub asks to turn it upright.

## Report

What was built; how large a full save became; which setting nobody could explain in a line, since that one should go.

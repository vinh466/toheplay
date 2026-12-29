# Packet td-settings: one list of settings, by player and by map

- **Milestone:** M9 of the [P3 plan](../plan.md); REQ-GAMES-028.
- **Tier:** T2. It may start with the ground;
  [Q-055](../../../questions.md#q-055-does-a-game-with-other-rules-than-the-maps-give-lamps) only decides one line of
  it.
- **Worker:** the master builds; a `reviewer` at effort high reads the change `[A]`.
- **Depends on:** `td-levels` (a level says its rules), `td-parts` (the panels stand apart).
- **Asked:** the owner, 2026-12-29: "các lựa chọn A B C D E F bạn suy nghĩ cho thành dạng có thể setting config thoe
  user theo map tùy đc nha" (make the choices A to F into settings, by player and by map).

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
| S3 | Where kept | The player's in the save; picture, music and what the device chose for itself on the device only. |
| S4 | Before what it sets | The list comes first, with what exists by then: picture, music, speed of reading. Later packets add their own lines. |
| S5 | Left out | Settings of the platform; sharing one's settings; a profile of settings. |

## Paths you may change

`games/hex-defense/` (`client/`, `client/ui/`, `content/` for what a level says, `rules/` for the start only, `test/`),
`apps/play/e2e`, `docs/product/games/hex-defense.md`, `docs/architecture/hex-defense.md`, this packet, the plan's log.

## Done when

- Every line of the two tables of precedence is a test, a value nobody knows any more among them.
- **A preference never changes a game:** the same orders under every value of every player's setting end with the same
  fingerprint.
- "Only this map" does not reach another map; closing and opening keeps both; "Về như cũ" clears both.
- A locked rule cannot be changed, by the drawer or by a changed save, and says why.
- The drawer at 360 × 780, 780 × 360 and 1280 × 800, by touch, mouse and keyboard, in Chromium and WebKit: nothing cut
  off, and the button that closes it stays free (in the trial the drawer covered it on a phone on its side).

## Report

What was built; how large a full save became; which setting nobody could explain in a line, since that one should go.

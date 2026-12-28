---
id: ADR-0015
title: Rooms that only order; each phone plays
status: accepted
date: 2026-12-28
deciders: owner
supersedes: none
sources:
  - docs/research/2026-12-28-hex-defense-deep-dive.md
  - docs/research/2026-12-28-co-op-zones.md
  - docs/decisions/0002-architecture-backbone.md
  - docs/decisions/0006-stack-baseline.md
  - docs/decisions/0014-a-frame-for-many-games.md
---

# ADR-0015: Rooms that only order; each phone plays

**Accepted by the owner, 2026-12-28, in chat:** "đòng ý" (agreed), and for the number of players "tối đã 3 nhé"
(three at most). It is the ADR that [ADR-0014](0014-a-frame-for-many-games.md), decision 7, asks for before rooms are
built.

## Context

- Thủ Thành is to be played by friends together (REQ-GAMES-019). ADR-0014 asks for an ADR on rooms first;
  [ADR-0006](0006-stack-baseline.md) has chosen their transport, `ws` in the API process.
- A game never talks to the server (ADR-0002, rule 3), and the platform never reads a game's source (ADR-0014, decision
  4).
- There is one API process, and a new version restarts it.
- The rules of Thủ Thành give the same game, to the last number, in Node, Chromium and WebKit. A whole game of three is
  about 110 orders, 5 kB.

## Options

1. **The server orders, each phone plays.** It stamps every order with a seat and a turn, keeps them in a row and passes
   them on. It knows no game. About 80 B/s down for each player. Someone who comes back plays the row from the start:
   0.54 s at worst for a game of six minutes, with the CPU slowed 6 times. It asks for rules that are exact everywhere.
2. **The server plays, phones show.** It needs each game's rules, in the right version, inside the API; 14 to 21 times
   the traffic; smoothing on the phone. It can hide cards and referee, which co-op does not need. Colyseus is this
   option ready-made.
3. **One phone is the host**, over WebRTC. The game ends when that phone leaves, and by [a count of Chrome's calls in
   2018](https://medium.com/@fippo/what-kind-of-turn-server-is-being-used-d67dbfc2ff5d) (read as a search summary) about
   one connection in six needed a server between the two anyway.

## Decision

Option 1.

1. **The hub holds the connection**, at `/ws`; the game speaks through the contract. It gains one optional capability,
   `room`: who sits where, orders out, turns in, who came and went. Its shape is a contract packet of its own.
2. **A room is its row of orders.** A turn is 100 ms; the clock stands still while a player pauses and while nobody is
   there. The server writes who gave the order, never what the message claims; it does not read the order.
3. **The row is kept in Postgres** (`tohe_rooms`), one line for each order. A restart of the API loses nothing: phones
   come back, get the row and go on. A room is deleted a day after its last order.
4. **Whoever comes in gets the row**, late or again. A phone asks for turns from the last one it has.
5. **Fingerprints:** every 50 turns each phone says its own. When they differ, all play the row again; when they differ
   still, the room stops and says so.
6. **One version of a game in a room.** A phone with another opens the room's version first.
7. **Who may come in:** players who are in Tò He, by a link or a short code from the one who opened the room. No
   strangers, no matching, no list of rooms for all.
8. **Checks at the door:** the `Origin`, the device's session, a seat in this room ([identity
   §5.3](../architecture/identity.md#53-csrf-and-origin-checks), point 6). Limits: 3 seats, one room for each player,
   256 bytes for an order, 20 orders a second for a seat.
9. **A second way for phones whose WebSocket does not come back:** the same numbered turns as server-sent events, and
   orders as `POST`. It is built if a real iPhone shows [the fault reported for
   it](https://bugs.webkit.org/show_bug.cgi?id=308073).
10. **Not for hidden cards.** A game where the server must know what a player may not see needs option 2, on ADR-0002's
    worker threads. That is another ADR, with Tiến Lên.

## Consequences

- **Easier:** rooms serve any game with exact rules, on any stack. The server work is small and has no version of a game
  in it. Every game can be played again from its row: for tests, for finding a fault, for showing a friend.
- **Harder:** a game that wants a room must be exact: whole numbers, no clock, no chance but a seed. The kit gets a
  check for it.
- **Given up:** a server that vouches for a result. A phone changed on purpose is found by its fingerprint, not stopped.
  Boards of co-op scores would need the server to play the row, which it could.
- **Changes elsewhere:** the [Game Contract](../architecture/contracts/game-contract.md), the module `rooms` in the
  [overview](../architecture/overview.md), `/ws` in [identity](../architecture/identity.md), what the privacy notice
  says is kept (REQ-OPS-006).

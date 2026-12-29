---
id: ADR-0017
title: The server grows by roles and rooms, and vouches for results afterwards
status: accepted
date: 2026-12-29
deciders: owner
supersedes: none
sources:
  - docs/research/2026-12-29-numbers-settings-and-growth.md
  - docs/decisions/0002-architecture-backbone.md
  - docs/decisions/0015-rooms-that-only-order.md
---

# ADR-0017: The server grows by roles and rooms, and vouches for results afterwards

## Context

- The owner, 2026-12-29: "tập trung server, mở rộng ngang dọc được" (centred on the server, able to grow sideways and in
  depth). Read as `[A]`: the server is where everything lasting lives, and more machines or a larger one must help
  without writing the system again.
- ADR-0002, rule 6: one instance until an ADR says otherwise. ADR-0015: the server puts orders in a row, phones play.
- [Measured](../research/2026-12-29-numbers-settings-and-growth.md#5-the-server): 400 rooms take about half a core; a
  whole game of three can be played again in 0.7 s. The database gives us 10 connections.

## Options

1. **Microservices now:** each part grows alone. Many things to run, for a load that does not exist.
2. **One process, no thought of growth:** least work now; state that hides in memory makes the second process a rewrite.
3. **One image that can take a role, and a few rules kept from the first day:** one process today, more by setting, not
   by rewriting.
4. **The server plays every game itself:** nothing to cheat. A step 20 times a second for every room, a late answer to
   every tap, and no play without a network.

## Decision

Option 3. Accepted by the owner on 2026-12-29, in chat, on the board that carried it: "ổn nha, nói là MVP k phải là
nhanh mà ẩu, và cần nghiên cứu thiết kế triển khai đủ chắc để mở rộng nữa nhé" (fine; an MVP does not mean fast and
careless, and the research, design and building must be solid enough to grow).

**Kept from the first day:**

1. **A room's name carries its place** (a number of the group it belongs to), so a door can send people to the right
   process without asking a database.
2. **Nothing lasting is only in memory.** A room is its row in Postgres; a process that dies loses no order.
3. **Modules speak through their public entry or the outbox,** as today, so a module can move out.
4. **Files and packs never change under their name,** so any copy may be kept anywhere, for ever.

**The steps,** each taken only when its sign is seen:

| Step | What runs | The sign |
| --- | --- | --- |
| S0 | One process: API, rooms, jobs | today |
| S1 | The same image in three roles: `api`, `rooms`, `jobs` | a release of the API disturbs a game, or checking results slows answers |
| S2 | Several processes for rooms, by the number in the room's name | one core of rooms is more than half busy at the usual peak |
| S3 | Several for the API | answers slow down with the processor full; needs a new budget of connections first |

A larger machine helps at every step, up to one core for each process. No step needs Redis or notifications of Postgres.

**The server vouches afterwards.** Where a result counts for others (later: boards, shared achievements), it plays the
row or the solo game's orders again, in a worker thread with limits of time and memory, and keeps the result only if it
is the same. For this a game may ship one more built file, `rules.js`: pure, no input or output, with `check(pack)` and
`replay(start, orders)`. The platform loads what the game built and never reads its source (ADR-0014). Who plays alone
without a board needs none of it.

## Consequences

- **Easier:** today's work is only the four rules. Boards for co-op become possible without a server that plays live.
- **Harder:** the version of the rules a game was played with must be kept as long as its result can be asked about.
- **Given up:** stopping a changed phone while it plays; it is found afterwards. Hidden cards still need a server that
  plays (ADR-0015, point 10).
- **Changes elsewhere:** the [overview](../architecture/overview.md); the packets `rooms` and `packs`.
  S1 to S3 are no packets of the MVP.

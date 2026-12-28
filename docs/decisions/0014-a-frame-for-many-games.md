---
id: ADR-0014
title: Tò He is a frame for twenty and more games, each built on its own
status: accepted
date: 2026-12-28
deciders: owner
supersedes: none
sources:
  - docs/product/vision.md
  - docs/research/2026-12-28-ux-20-games.md
  - docs/research/2026-12-28-client-stacks.md
  - docs/research/2026-12-28-architecture-review.md
  - docs/research/2026-12-28-tower-defense.md
  - docs/questions.md
---

# ADR-0014: Tò He is a frame for twenty and more games, each built on its own

## Context

- The vision quotes v1: "a handful of small games", and names "No real-time action multiplayer. Turn-based tables are the
  goal." as a non-goal.
- The platform review (M8) measured the shelf, six client stacks and the cost of one more game. Its notes proposed a flow,
  eight changes and five questions.
- The owner, 2026-12-28, in chat, on the report of that review:
  - "tôi đọc report r, đè xuất ổn nha, chọn luồng A bấy giờ ổn" (I have read the report; the proposals are fine; flow A is
    good for now);
  - "chúng ta sẽ làm khung cho các game có thể đọc lập build lên, game có thể tự phải xử lý load nếu nặng (ta chỉ hỗ trợ
    browser và chuyến hướng vào, hay hỗ trợ các nền tảng chung như user, invite, telemetry, ... )" (we make a frame on which
    games can be built independently; a game may have to handle its own loading if it is heavy; we only support the browser
    and the way in, and the common platform: users, invites, telemetry and so on);
  - "game tiếp theo sẽ là 1 game thủ thành dùng therejs (…) hỗ trợ chới đơn (MVP, mở rộng tốt về hình ảnh, lối chơi, ...) sau
    đó là hỗ trợ coop 2 và 3 người nữa" (the next game is a tower defense on Three.js: single player first, made to grow in
    looks and play; then co-op for 2 and 3).

## Options

1. **A frame for many independent games.** The platform keeps what every game shares; a game owns the rest, its loading
   included. The boundary is the Game Contract, which six stacks passed unchanged.
2. **Stay a handful of small games.** Nothing changes, and neither the shelf nor a 3D game fits.
3. **A platform that also carries engines, loading screens and budgets.** More for each game to lean on, and more to change
   each time a game differs. The review leaned this way with `loading` and `playable` messages; the owner chose otherwise.

## Decision

Option 1. The points marked `[A]` are the master's reading, for the owner to correct.

1. **The aim is twenty and more games.** "A handful of small games" leaves the vision.
2. **What the platform gives:** the way in and the way out (the shelf, the address, the frame, the shared menu), users and
   invites, saves and their sync, theme and settings, telemetry, and later rooms. Each is optional to a game, except the
   contract's handshake `[A]`.
3. **What a game owns:** its stack, its build, its assets, its size and its loading. A heavy game says `ready` as soon as it
   can draw, and then shows its own progress. The contract gains no `loading` or `playable` message, and heavy games are
   welcome. The shelf may say a game's size before a first opening `[A]`.
4. **Built on its own** means `[A]`: from its folder alone, with its own dependencies and any tool, a game yields static
   files and a `game.json`; the platform reads that result and never the source. Our kit (`game-ui`, the build preset) is an
   offer, not a condition. Adding a game touches no file outside its folder.
5. **Games stay first-party** ([Q-010](../questions.md#q-010-will-third-parties-build-games) is still open): independent is
   about the build, not about who builds.
6. **The shelf follows flow A**, "Chơi tiếp" ([the note](../research/2026-12-28-ux-20-games.md)). Flow B's line for each
   game waits for a second game that needs it.
7. **Real-time co-op for 2 to 3 players is allowed.** The non-goal becomes: no real-time play against each other `[A]`. How
   rooms work is a later ADR, before anything of co-op is built.

## Consequences

- **Easier:** a new game, on any stack, without waiting for the platform; the platform stays small.
- **Harder:** games will load and look less alike. The kit and the shared menu are what keeps them one family.
- **Given up:** a budget that fails a heavy game. The kit reports size and time to `ready`, and does not judge `[A]`.
- **Changes elsewhere:** the [vision](../product/vision.md); the [P3 plan](../plans/p3-mvp/plan.md) (M8's build packets, M9,
  M10); [the games' requirements](../product/requirements/games.md).

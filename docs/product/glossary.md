---
id: PRODUCT-glossary
title: Glossary
status: draft
date: 2026-12-14
sources:
  - archive/v1/tohe-PRD.md
  - docs/decisions/0009-private-app-for-friends.md
  - docs/architecture/identity.md
---

# Glossary

The terms players and docs use. Code, docs and player-facing copy use the English term; the Vietnamese one is for a
game switched to Vietnamese (ADR-0023).
Vietnamese terms with no source are the master's `[A]`, 2026-12-14, until the copy is written.

| English | Tiếng Việt | Meaning | Source |
| --- | --- | --- | --- |
| Tò He | Tò He | The app: small games for friends the owner invites | [vision](vision.md) |
| owner | chủ | The person who runs Tò He and invites players | ADR-0009 |
| player | người chơi | A person with a profile, 16 or over | [vision](vision.md) |
| profile | hồ sơ `[A]` | The one identity of a person, keyed by a UUID | [identity §2.1](../architecture/identity.md#21-actors-and-objects) |
| username | tên người dùng `[A]` | The name a person picks once; friends see it | ADR-0009 §2 |
| device | thiết bị | A browser that holds one profile at a time | ADR-0009 §3 |
| invite code | mã mời `[A]` | A code, made by the owner or a player the owner allows, that lets in one new person or as many as it was made for | ADR-0009 §4, ADR-0022, ADR-0025 |
| account | tài khoản Google `[A]` | The Google account a profile is bound to; one account, one profile | ADR-0012 |
| sign in | đăng nhập `[A]` | Signing in with the profile's Google account puts the profile on a device | ADR-0012 |
| sign out | đăng xuất `[A]` | A device leaves its profile | ADR-0012 |
| entry page | trang vào `[A]` | `/`, closed, for invited players | ADR-0009 §1 |
| hub | (not shown) | The Play app at `/play` that frames games | [Play hub](../architecture/play.md) |
| shelf | Sạp | The list of games in the hub | v1 PRD §5.2 |
| game | trò chơi, trò | A sandboxed web app on its own origin, speaking the Game Contract | ADR-0008 |
| Game Contract | (not shown) | The only interface between a game and the hub | [Game Contract](../architecture/contracts/game-contract.md) |
| conformance kit | (not shown) | The checks a game passes before it is served | [Game Contract §11](../architecture/contracts/game-contract.md#11-a-game-must-and-must-not-protocol-1) |
| save | bản lưu `[A]` | A game's data, written on the device first, then synced | [save sync](../architecture/contracts/save-sync.md) |
| offline | mất mạng | No network: a game opened once still plays | v1 PRD §5.5 |
| install | cài app, Cài Tò He | Add the hub to the home screen as a web app | v1 PRD §5.5 |
| play now | Chơi ngay | Start the game at once | v1 PRD §5.1 |
| daily | Mỗi ngày | A mode seeded by the date; counts days, never consecutive days | Q-002 |
| personal best | kỷ lục `[A]` | A player's best score, kept on the device | v1 PRD §9 |
| table, room | bàn, phòng | A turn-based online game among players (NEXT) | v1 PRD §8 |
| board | bảng xếp hạng | Scores of all players by week and all time (NEXT) | v1 PRD §9 |
| ranked run | lượt xếp hạng `[A]` | A run the server replays to trust its score (NEXT) | v1 PRD §9 |
| first invite | (not shown) | The first friend the owner invites; part of go-live, which the owner decides | [P3 plan](../plans/p3-mvp/plan.md#goal) |
| tier | (not shown) | A priority: MVP, NEXT, LATER, IDEA; never a status | ADR-0001 |

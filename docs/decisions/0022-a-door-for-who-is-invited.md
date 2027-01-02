---
id: ADR-0022
title: Everything is behind the sign-in, and a player the owner allows may invite
status: accepted
date: 2027-01-02
deciders: owner
supersedes: none
sources:
  - docs/decisions/0009-private-app-for-friends.md
  - docs/decisions/0012-sign-in-with-google.md
  - docs/architecture/identity.md
---

# ADR-0022: Everything is behind the sign-in, and a player the owner allows may invite

## Context

- Public pages for the hub and each game were drawn on 2027-01-02, and the rules that would come with them read. The
  owner turned them down: "tôi muốn toàn bộ đều private sau login, ko mo public gi ca … nhu cầu thực sự chỉ là tôi
  shared cho bạn bè tôi có thể chơi cùng nhau thôi, có thể chỉ có thể tạo tài khoản khi có lời mời từ game hay từ hub".
- ADR-0009 already closes the site and ADR-0012 already refuses an account without an invite. Three things were missing:
  an invite was made only by a command, a link to a game was forgotten on the way through the sign-in, and a stranger
  was told about invites.

## Options

1. **Only the owner's commands make invites,** as until now. Nothing to build; inviting a friend needs a terminal.
2. **Invites from the hub, by a right the owner gives.** One column and one route.
3. **Every player may invite.** Simpler still; the owner no longer knows who is in.

## Decision

Option 2. The owner, 2027-01-02: "ok Người lạ vào trang thì chỉ thấy nút đăng nhập -> nếu người dùng đã tạo qua lời mời
r thì cứ dùng, còn case người lạ sau login gg nếu chưa đc tạo thì báo trang không khả dụng gì gì đó hợp lý nha".

1. **Someone who is not signed in sees the name and the button to sign in,** on `/` and on every path of the hub. No page
   names a game or speaks of invites.
2. **An account without a profile, signed in without an invite, is told "This page is not available"** and may choose
   another account. Nothing is written about it (ADR-0012 §4 stays).
3. **A profile may invite when the owner allows it** (`profiles.can_invite`, off for everyone at first), by command. Such
   a player makes invites in the hub, 20 a day at most `[A]`. An invite stays what ADR-0009 §4 made it: one person, 7
   days, its code in the fragment.
4. **A link may name a game:** `/play/<id>#invite=<code>` for someone new, `/play/<id>` for who is in. The sign-in ends in
   that game, not on the shelf.

## Consequences

- One migration adds the column; nobody can invite from the hub until the owner has run `invite allow`.
- The games' files stay on origins of their own without a sign-in, as before (ADR-0008): who knows the exact address of
  a file can fetch it. They hold no player's data.
- An invite from inside a game needs a message in the Game Contract, and is not part of this.

---
id: ADR-0025
title: One invite may let in several new people
status: accepted
date: 2027-01-02
deciders: owner
supersedes: none
sources:
  - docs/decisions/0009-private-app-for-friends.md
  - docs/decisions/0022-a-door-for-who-is-invited.md
  - docs/architecture/identity.md
---

# ADR-0025: One invite may let in several new people

## Context

- An invite let in one person (ADR-0009 §4, kept by ADR-0022). A link sent to a group of friends worked for the first only.
- The owner, 2027-01-02: "làm link mời người mới có thể reuse đi, dạng set bao nhiu lượt tạo tài khoản mới đi".

## Options

1. **A link without a limit until it expires.** Whoever gets hold of it comes in, however many they are.
2. **The one who makes it says how many new people it lets in.** What a lost link can cost is known beforehand.

## Decision

Option 2. It changes only the "single use" of ADR-0009 §4; the 7 days, the code in the fragment and who may invite stay.

1. **A number of new people, 1 to 20** `[A]`, is chosen when the link is made; 1 when nothing is said. It does not change after.
2. **Only a new account uses one up.** Who has an account signs in by the link as by any other, and a taken name costs nothing.
3. **The invite is used up with the last one,** also when several come at the same moment. It then answers as an expired one does.
4. The owner's command takes `--uses <n>`, and `invite list` shows how many came. Revoking stops what is left.

## Consequences

- A link that gets out lets in as many strangers as it has uses left. Only the owner can revoke it, by command.
- The row names only the last person who came by it (`consumed_profile_id`).
- The limits stay per invite: 30 checks of a name in 10 minutes are shared by all who join by one link at that time.

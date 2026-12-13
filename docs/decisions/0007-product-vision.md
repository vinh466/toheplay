---
id: ADR-0007
title: Product vision: v1's vision upgraded for 16+ players
status: accepted
date: 2026-12-07
deciders: owner
supersedes: none
sources:
  - archive/v1/tohe-PRD.md
  - docs/plans/p1-product-reframe/plan.md
  - docs/plans/p1-product-reframe/log.md
  - docs/plans/p2-architecture/log.md
  - docs/questions.md
---

# ADR-0007: Product vision: v1's vision upgraded for 16+ players

## Context

- The rebuild is a new design, not a port of the v1 .NET backend to Node.js. The owner, 2026-12-13, in chat:
  "lần này k đơn gian r 1 đợt migrate BE dotnet sang nodejs k, mà là đợi vừa chuyển về nâng cấp thiết kế để fullstack
  thiết kế mới từ đầu mạnh mẽ ổn định và mở rộng nhanh và tốt hơn" (this time it is not simply a migration of the
  .NET backend to Node.js; it is a move that upgrades the design: full-stack, designed anew from scratch, robust,
  stable, and faster and better to extend). ADR-0001 already records the rebuild "from scratch" (owner, 2026-12-07);
  the vision had no line saying why.
- The rebuild has no vision yet. ADR-0001 makes `docs/product/vision.md` its home and allows a change to it only
  through an ADR. Writing it is a P1 output ([P1 plan](../plans/p1-product-reframe/plan.md)).
- The input is v1's vision, principles and audience (v1 PRD §1–§3), with the lessons behind them (v1 PRD §21). The v1
  PRD is an input, not the spec (AGENTS.md).
- P1 triaged v1 PRD §1–§3 and raised three conflicts in v1's own text (P1 plan, rows §1–§3; P1 log, 2026-12-07):
  1. v1 §1 item 2 makes in-app browsers (Zalo, Messenger, Facebook) a must, while the owner dropped their testing:
     "In-app browser của Zalo/FB/Messenger ko cần làm" (no need to do it) (owner, 2026-12-07,
     [P2 log](../plans/p2-architecture/log.md)).
  2. v1 §1's go/no-go test says "a child plays", while v1 §3 targets players aged 16+ (Q-001).
  3. v1 §2's "no streaks that punish" conflicts with Ghép Khối's consecutive-day streak (v1 PRD §18; Q-002).

## Options

1. **Keep v1's vision verbatim.** No work, but it keeps all three conflicts: a promise nobody tests, a test about a
   child, and a streak rule that two games read differently.
2. **Upgrade v1's vision with three edits** (proposed in P1): in-app browsers best effort; a go/no-go test about a
   player on the reference weak phone; streaks as Q-002 option 2. Keeps everything v1 got right and removes the
   conflicts.
3. **Rewrite the vision.** No source asks for a different product; it would discard v1's lessons (v1 PRD §21) and
   cost a new round of owner decisions.

## Decision

Option 2. The owner accepted the P1 first decisions as proposed on 2026-12-07: "ok hết, merge và làm đi" (all fine,
merge and go ahead) ([P1 log](../plans/p1-product-reframe/log.md)). Written into
[vision.md](../product/vision.md):

1. **§1 Vision: upgrade.** v1's quote, name and player's loop stay, with three edits:
   1. Reaching someone with a link targets Android and iPhone browsers. In-app browsers (Zalo, Messenger, Facebook)
      are best effort: not tested, not promised.
   2. The first go/no-go test is about a player on the reference weak phone (v1 PRD §21.11), not "a child".
   3. Streaks follow Q-002 option 2: a daily counts days, never consecutive days, and a missed day never removes
      anything.
2. **§2 Principles and non-goals: keep** as written in v1, with Q-002's rule.
3. **§3 Audience: upgrade.** Players aged 16+ first; family as a later layer (Q-001 option 2); every game still
   declares its own age. Communities follow Q-004, which is open: the vision neither keeps nor drops them.
4. **Why the rebuild** (owner, 2026-12-13, quoted in Context). A new section of the vision names the rebuild a new
   full-stack design, not a port, with three goals: **robust**, **stable**, and **fast to extend**. "Fast to extend"
   is read as adding games and features quickly and safely, not as running beyond one API instance, which stays a
   non-goal (v1 PRD §2). The owner confirmed this reading on 2026-12-13: "ok đúng ý r đó".
5. **Not in the vision.** The MVP (Q-006 option 1) and the games that come back (Q-007 option 2) are plan facts; the
   vision links them and does not copy them.

## Consequences

- Requirements, game specs and checks target Android and iPhone browsers. No requirement promises in-app browsers,
  and no check tests them.
- Every daily mode in a game spec follows Q-002: it counts days, never consecutive days, and a missed day never
  removes anything. Ghép Khối's streak becomes a count (Q-002).
- The first go/no-go test runs on the reference weak phone (v1 PRD §21.11), the device a game spec already sets its
  performance target on (`docs/templates/game.md`).
- v1's code and design are inputs to compare against, never a default to copy: a v1 choice comes back only when a
  triage row or an ADR keeps it.
- An ADR that trades away one of the three rebuild goals (robust, stable, fast to extend) says so in its
  consequences.
- Child profiles and child safety (v1 PRD §6.3) wait for the family layer (Q-001, Q-011).
- Open, and named in the vision as open: Q-004 (communities and invite codes) and Q-010 (third-party games; until it
  is answered, games are first-party only, ADR-0002).
- On acceptance, `vision.md` moves to `accepted` with this ADR. Any later change to it needs a new ADR (ADR-0001).

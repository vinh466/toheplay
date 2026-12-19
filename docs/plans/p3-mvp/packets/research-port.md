# Packet research-port: How the v1 games port, and whether Phaser 4 comes with them

- **Milestone:** M3 of the [P3 plan](../plan.md); de-risks REQ-GAMES-001, REQ-GAMES-002 and REQ-GAMES-003.
- **Tier:** T3 research. The master reports and recommends; **the owner decides** whether Phaser 4 enters the catalog
  (an ADR if it does). Nothing here changes the product.
- **Worker:** the master, with opencode scouts through `pnpm crew` ([Crew](../../../guides/crew.md)) reading v1. The
  owner allowed it, 2026-12-19: "bạn đc quyền gọi worker claude hay opencode".
- **Depends on:** v1's repository (`vinh466/tohe-play`, private) still existing. Runbook step 9 deletes it; this
  packet's clone and report come first, and whether it stays until the ports are done is
  [Q-029](../../../questions.md#q-029-keep-v1s-repository-until-the-ports-are-done).

## Goal

Before the first port starts (M4, Ghép Khối), know for each of the three v1 games what its rules are, how much of
its code is pure rules, what it needs from an engine, and what its assets and licences are; and know what Phaser 4
costs a player on a weak phone against a framework-free canvas. End with one recommendation the owner can accept or
refuse.

## Read first

The plan's "Port risk first" and M4–M6, P1's log on Q-007 (the games are Phaser 4), the architecture backbone
research (the 1.4 MB figure), the Game Contract §8 budgets, `docs/product/games/hello.md`, v1's `games/<game>/SPEC.md`.

## Decisions

| # | Point | Proposal `[A]` |
| --- | --- | --- |
| R1 | Which games | All three ported in P3: `merge-block`, `tap-merge`, `fill-blocks` (the plan names two; the third costs one more scout). |
| R2 | Where v1 is read | A read-only shallow clone in the master's job folder, never in this repository. v1 code goes to opencode's provider: it is being ported into this public repository anyway. |
| R3 | The weak phone | The owner's Galaxy A55 is not on this machine. The master measures in Chromium with CPU throttling ×6 and a mid-tier network as a stand-in, and says so; a real-phone run is the owner's, optional, with the same page. |
| R4 | What is measured | Bytes of JavaScript (raw and gzip) and time to first frame for: Phaser 4 with an empty scene, Phaser 4 with a board of tiles and a tween, and the same board on a plain 2D canvas. Frame time while tweening, p50 and p95. |
| R5 | The spike | Lives in the job folder, not committed; the report carries its source in an appendix short enough to rerun. |

## Scope

**In:** the three games' rules, code map, engine use, hub contract, assets and licences, tests, port risks; the
measurement; a report in `docs/research/`. **Out:** porting code, the game kit (M3's `kit`), ADRs (the owner's
decision comes first), v1's other games (`tien-len`, `van-du-ky`, `vuon-rau`: named, not studied).

## Paths you may change

`docs/research/**`, `docs/questions.md`, this packet, the plan's log.

## Done when

- `docs/research/2026-12-19-v1-port.md` answers, per game: rules, pure-rules share of the code, engine features used,
  assets with licences, risks; and gives the measurement table with its method and the stand-in caveat.
- Every fact a decision rests on names the v1 file it comes from, with lines where it rests on a few, and the master
  opened it, not only a scout.
- The report ends with one recommendation and what the owner is asked to decide, in Vietnamese and English.
- `pnpm verify` passes.

## Report

The research note's path; the crew runs used, their verdicts and what they cost; the owner's question.

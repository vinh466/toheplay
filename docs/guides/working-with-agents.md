# Working with agents

How work is done in this repository. Tò He is built mainly by AI agents and decided by the owner; the owner kept v1's
agent-first model for the rebuild (v1 PRD §17). This guide adapts it to the planning phases. Build-phase gates (lint,
typecheck, tests, screenshots) are added once P2 picks the stack.

## Roles

- **Owner:** decides product, risk and anything over the ADR threshold. Final say on every verdict in P1. Merges
  pull requests, or tells the master to.
- **Master** (the main session): plans, writes packets, reviews every worker's output, commits.
- **scout:** read-only search and summaries.
- **builder:** one change per packet, in its own worktree.
- **chore:** mechanical changes.
- **reviewer:** read-only review of a diff, ADR, spec or plan.

Workers never commit, push, deploy or decide design. At most four at a time, never two on the same files.

Cheap parallel workers (opencode, headless Claude) run through `pnpm crew`, with briefs, gates, a safety canary and a
ledger the master learns from: [Crew](crew.md).

## The loop

sync → classify → research → spec or packet → build → verify → review → PR → merge → log.

In P0–P3 "build" means writing docs: an ADR, a requirement file, a research note.

## Risk tiers

- **T1:** the master approves; the owner reviews the diff.
- **T2:** the owner reads the packet before the work starts.
- **T3:** contract, identity, security, data schema, a new service or dependency, the vision. The owner decides before
  anything is written. The record is an ADR, or the Decisions table of a packet the owner accepted as the record
  (owner, 2026-12-07; K8 I7 and K11 V8 in the [M0 log](../plans/m0-walking-skeleton/log.md)).

## Research depth

- **R0:** none needed. **R1:** a quick check, cited inline.
- **R2:** a note in `docs/research/`: sourced facts, options, cost, licence, risk, recommendation.
- **R3:** a time-boxed spike, written up as an R2 note.

## Packets

A packet holds: goal, docs and decisions to read, scope in and out, the paths it may change, done-when (checks),
constraints, open questions, and the report to return. No packet, no worktree.

## Day-to-day calls

The owner, 2026-12-13: "cứ tự quyết định các giả định tốt sạch rẻ ổn định và tự làm đi" (decide the good, clean,
cheap and stable assumptions yourself and get on with it). So:

- The master settles every call that is not T3 and is not an open `Q-`: it picks the good, clean, cheap, stable
  option, marks it `[A]`, logs it, and keeps going. The owner sees it in the pull request.
- A T2 packet needs no owner read before its build, if a `reviewer` at effort high has read it and the master took
  every finding. The owner reads it in its pull request. The owner confirmed this reading on 2026-12-13: "D5 yes".
- T3 points and open questions still wait for the owner.

## Stop rules

Stop and ask the owner on: a T3 change; an ambiguous spec or an open `Q-`; a destructive action or a write to
anything live; the same fix failing twice; a check that would have to be weakened; a failure nobody can explain.

When every next step waits on the owner, the master reports with the whole status drawn in Excalidraw: phases,
packets, pull requests, what blocks what, and the decisions the owner owes (owner, 2026-12-13).

## Every change

- `node scripts/check-docs.ts` passes.
- Owner decisions from chat are written down in the same change.
- The PR description has a `Docs:` line and names each worker that ran, its effort and its rounds.

# Crew

Crew is the master's tool for cheap parallel AI workers (opencode and Claude Code): it runs briefs, gates their changes, and records verdicts in a ledger. It is a separate package with no dependency on the app, so it can move to another repository.

## Requirements

- Node with type stripping
- `opencode`
- `claude`

## Commands

- `crew run <brief.md>... [--parallel N]` — run briefs, at most N at once (default 3, at most 4).
- `crew verdict <runId> accept|rework|reject <why...>` — record a verdict and its cause.
- `crew stats [--by worker|preamble]` — show answer, gate and accept rates, and recent causes.
- `crew show <runId>` — print a run's report.
- `crew clean <runId>... | --all` — remove build worktrees (run folders and the ledger stay).
- `crew canary [opencode|claude]` — prove no worker can break its limits, as scout and as build (after any update).

## Guide

See [the crew guide](../../docs/guides/crew.md) for everything else.

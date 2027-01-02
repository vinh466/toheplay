# AGENTS.md

Entry point for every contributor, human or agent. Tool folders (`.claude/`, `.opencode/`) only point here;
`.opencode/opencode.json` also holds the crew agents' tool limits ([Crew](docs/guides/crew.md)).

## What this is

Tò He is a calm, private web portal of small games for friends the owner invites (ADR-0009): no ads, no tracking,
playable in a phone browser in seconds. This repository
is its rebuild on full-stack Node.js / TypeScript (owner, 2026-12-07). The v1 product is described, roughly, in
[archive/v1/tohe-PRD.md](archive/v1/tohe-PRD.md); it is an input, not the spec.

**Current phase:** see [docs/plans/roadmap.md](docs/plans/roadmap.md). Do not infer status from anywhere else.

## A recipe first

What is added again and again has one page that is enough by itself: it says what to decide, each step with its command,
and where to stop. When your task is one of these, go there and skip the read order below.

| Task | Recipe |
| --- | --- |
| A new small game | [docs/guides/recipes/a-new-game.md](docs/guides/recipes/a-new-game.md) |
| A new island (level) for Hex Defense | [docs/guides/recipes/a-new-island.md](docs/guides/recipes/a-new-island.md) |
| A new enemy for Hex Defense | [docs/guides/recipes/a-new-enemy.md](docs/guides/recipes/a-new-enemy.md) |
| A new tower for Hex Defense | [docs/guides/recipes/a-new-tower.md](docs/guides/recipes/a-new-tower.md) |

## Read order

1. This file.
2. [ADR-0001](docs/decisions/0001-knowledge-system.md): how knowledge is organised. Its rules bind every change.
3. [docs/plans/roadmap.md](docs/plans/roadmap.md), then the plan of the active phase.
4. [docs/questions.md](docs/questions.md): what is still open. Never resolve an open question silently.
5. [docs/guides/working-with-agents.md](docs/guides/working-with-agents.md): how work is done.
6. Only then the product, architecture and decision docs your task touches.

## Where knowledge goes

| Kind | Home | Changes |
| --- | --- | --- |
| Vision, principles, non-goals | `docs/product/vision.md` | Only through an ADR |
| Vocabulary (vi + en) | `docs/product/glossary.md` | Living |
| Requirements (`REQ-<AREA>-NNN`, tier) | `docs/product/requirements/<area>.md` | Living, target state |
| Game specs | `docs/product/games/<game-id>.md` | Living |
| System design, contracts, data model | `docs/architecture/` | Living, mirrors the code |
| Decisions (`ADR-NNNN`) | `docs/decisions/` | Immutable once accepted; superseded, never edited |
| Research notes and spikes | `docs/research/` | Closed with a conclusion, then frozen |
| Status, order, milestones, logs | `docs/plans/` | The only place for status |
| Open questions (`Q-NNN`) | `docs/questions.md` | Resolved by a link to where the answer lives |
| Lessons learned | `docs/lessons.md` | Append-only |
| How to work | `docs/guides/` | Living |
| The master's tools (`crew`) | `tools/` | Living; no app imports them |
| Runbooks, incidents | `docs/ops/` | Once something runs |
| Templates | `docs/templates/` | Copy, do not link |
| Raw ideas, owner notes | `inbox/` | Triaged and emptied each planning session |
| v1 material | `archive/v1/` | Read-only; cite as `v1-ADR-NNNN` or `v1 PRD §N` |

## Rules

- One fact, one home: link, never copy.
- Specs carry no status. Tiers (`MVP`, `NEXT`, `LATER`, `IDEA`) are priorities, not progress.
- Mark facts (with a source), assumptions (`[A]`) and decisions (who, when). Owner quotes stay in Vietnamese,
  word for word.
- An owner decision made in chat is written down in the same change that acts on it.
- An ADR is needed for anything expensive to reverse; see ADR-0001 for the threshold.
- English for docs, code, commits and player-facing copy. A game has every word in Vietnamese too (ADR-0023).
- Every PR has a `Docs:` line.
- To see and play what you change, use `pnpm dev` and `pnpm agent`: [the agent's
  loop](docs/guides/development.md#the-agents-loop). Run `pnpm check` before every commit (Node 26); CI runs everything
  else, and nothing merges before it is green.
- `node scripts/check-docs.ts --fix` regenerates the ADR index. Never edit generated files by hand; never weaken a check
  to make it pass.

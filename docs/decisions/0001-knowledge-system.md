---
id: ADR-0001
title: Knowledge system for the Tò He rebuild
status: accepted
date: 2026-12-07
deciders: owner
supersedes: none
sources:
  - archive/v1/tohe-PRD.md
---

# ADR-0001: Knowledge system for the Tò He rebuild

## Context

- Tò He is being re-planned from scratch on a full-stack Node.js / TypeScript stack (owner, 2026-12-07).
- The input is a rough v1 PRD (`archive/v1/tohe-PRD.md`, extracted 2026-12-07 from `vinh466/tohe-play@4b5700c`).
  It is an idea, not a final spec (owner, 2026-12-07).
- The product is long-lived and built mainly by AI agents, with the owner deciding. The knowledge base is the spec,
  the memory and the agents' working context, so it is designed first.
- Failures seen in v1 (source: v1 PRD §21, §22):
  1. **Status drift.** A "Where things stand" table contradicted the rows above it and the ADRs (§22.8).
  2. **Unrecorded decisions.** The owner set UAT aside on 2026-10-24, and the spec never recorded it (§22.3).
  3. **Contradicting rules.** A daily streak in one game broke the platform's "no punishing streaks" rule (§22.2).
  4. **Status mixed into specs.** [LIVE]/[PLANNED]/[IDEA] tags lived inside requirement text and aged badly.
  5. **Volume.** 59 ADRs, plan spaces, specs and guides with no single map made an "always read X first" rule hard.

## Decision

### Principles

1. **One fact, one home.** Every kind of knowledge has exactly one canonical place. Other places link to it and never
   copy it.
2. **Split by rate of change.** *Why* (decisions) is immutable. *What* (product) and *How* (architecture) are living
   and describe the target. *Now* (status, plans) is volatile. *Learned* (research, lessons) is append-only.
3. **Status lives only in plans.** Specs never carry status. A spec says what is true of the product; the roadmap says
   how far along it is.
4. **Facts, assumptions, decisions are marked.** A fact names its source. An assumption is tagged `[A]`. A decision
   names who made it and when. An owner quote is kept word for word (Vietnamese) with an English gloss.
5. **Traceable IDs.** Requirements, decisions and questions have stable IDs, so a requirement can be followed to its
   ADR, its plan and its tests.
6. **The repo is the source of truth; tools are adapters.** Rules live in `docs/` and `AGENTS.md`; gates live in CI.
   `.claude/` and similar folders only point at them.
7. **Checked, not trusted.** CI checks front-matter, links, IDs and indexes, so drift fails a build instead of
   waiting for an audit.
8. **English** for docs, code and commits; Vietnamese for player-facing copy and owner quotes.

### Layout

```text
AGENTS.md                    Entry point: the map below, the working rules, the read order
docs/
  product/                   WHAT and WHY, for players. Living, target state, no status.
    vision.md                Vision, principles, non-goals. A change needs an ADR.
    glossary.md              One vocabulary (vi + en). Code and docs use these terms.
    requirements/<area>.md   One file per area. Each requirement has an ID (REQ-<AREA>-NNN) and a tier.
    games/<game-id>.md       One spec per game: design, rules, ages, budget.
  architecture/              HOW. Living, target state, mirrors the code.
    overview.md              System context, surfaces, components, trust boundaries.
    contracts/               Public contracts (Game Contract, API, events), versioned.
    data-model.md            Entities and ownership.
  decisions/                 ADRs. Immutable once accepted; changed only by a superseding ADR.
    README.md                Generated index: id, title, status, supersedes.
  research/                  Notes (R2) and spikes (R3). Dated, sourced, closed with a conclusion.
  plans/                     NOW. The only place for status and order.
    roadmap.md               Milestones, their state, and links to requirement IDs.
    <milestone>/             plan.md (scope, packets) + log.md (dated, append-only).
  questions.md               Open questions register: Q-NNN, owner, status, resolution link.
  guides/                    How to work: setup, agent workflow, review, release.
  templates/                 Templates for ADRs, requirements, research notes, plans.
  ops/                       Runbooks, incidents, postmortems (once something runs).
  lessons.md                 Lessons learned, append-only, each linked to its evidence.
archive/v1/                  The v1 PRD and inventory. Read-only; cited, never edited.
inbox/                       Raw ideas and owner notes, untriaged. Emptied at each planning session.
```

### Document rules

- **Front-matter** on every doc in `product/`, `architecture/`, `decisions/`, `research/`: `id`, `title`, `status`
  (`draft` | `proposed` | `accepted` | `superseded` | `closed`), `date`, `sources`.
- **Requirement tiers** replace v1's status tags: `MVP`, `NEXT`, `LATER`, `IDEA`. A tier is a priority, not a status.
  Moving a requirement between tiers is a plan change and is logged in the roadmap.
- **ADR threshold:** anything expensive to reverse — stack, contract, identity, security, data schema, a new service
  or dependency, a change to `vision.md`, or a change to this ADR.
- **Owner decisions** made in chat are written down in the same change that acts on them: an ADR if it passes the
  threshold, otherwise a dated line in the relevant plan log or `questions.md`.
- **Every PR** has a `Docs:` line naming the docs it changed, or `Docs: none` with a reason.

### Knowledge flow

```text
inbox / question ──► research (if needed) ──► ADR (if over threshold) ──► product / architecture spec
                                                                              │
lessons.md ◄── plan log ◄── code + tests ◄── packet ◄── plans/<milestone> ◄──┘
```

### Planning phases for the rebuild

1. **P0 — Knowledge base.** This ADR, `AGENTS.md`, the skeleton, the v1 archive.
2. **P1 — Product reframe.** Triage every v1 PRD section (keep / cut / upgrade / later) in
   `plans/p1-product-reframe/`; resolve v1 §22 open questions into `questions.md`; write `vision.md` and
   `glossary.md`; write requirements with tiers.
3. **P2 — Architecture and stack.** ADRs for the Node/TS stack choices (monorepo, frameworks, database, realtime,
   hosting); `architecture/overview.md`; the Game Contract v2.
4. **P3 — MVP plan.** Milestones in `roadmap.md`, each with its requirement IDs and packets.
5. **Build** follows the loop in `guides/` (v1 PRD §17, kept by the owner).

### Checks (added in P0/P2)

- Markdown lint and link check.
- Front-matter schema check.
- ID check: every `REQ-`, `ADR-`, `Q-` reference resolves; no ID is reused.
- ADR index regenerated and compared in CI.

## Consequences

- Positive: status cannot drift into specs; every decision has a home; agents get one map and a short read order.
- Negative: more ceremony per change (IDs, front-matter, `Docs:` line). Mitigated by templates and generated indexes.
- Not decided here: the stack (P2).

## Owner decisions (2026-12-07)

1. **Wiki.** Product knowledge lives only in this repo. The personal Outline wiki is not a source for Tò He.
2. **Status.** `docs/plans/` is the only source of status until the build starts; after that, GitHub Issues hold
   bugs only. Accepted as proposed `[A]`: the owner restated the proposal without changing it.
3. **v1 ADRs.** Numbering restarts at 0001. v1 ADRs are cited as `v1-ADR-NNNN`, never copied. Accepted as proposed
   `[A]`, as for 2.
4. **Requirement IDs** (`REQ-<AREA>-NNN`) apply from P1.
5. **Repository.** Start now: `git init` and build P0.

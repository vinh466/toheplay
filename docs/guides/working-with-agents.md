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

Workers never push, deploy or decide design, and commit only on [a branch of their own](#side-by-side). At most four at
a time, never two on the same files.

Cheap parallel workers (opencode, headless Claude) run through `pnpm crew`, with briefs, gates, a safety canary and a
ledger the master learns from: [Crew](crew.md).

## Who builds what

Strong agents build the base and decide the architecture; weaker, cheaper ones extend it (the owner's words are in the
packet [easy-to-extend](../plans/p3-mvp/packets/easy-to-extend.md)). So:

- **The strong agent's:** rules of a game and their judge, the kit, the shell, the contract, scripts and checks, the
  numbers of a new thing, and every recipe.
- **The weaker agent's:** what a [recipe](recipes/) describes, inside the paths the recipe names. It gets the recipe and
  a few sentences, no more. When something outside those paths is missing, it stops and says so.
- **A weak agent's fault is first a question to the base.** What it did wrong, or needed long for, is taken away, or
  found by a check that says how to mend it; a line in the recipe is the last resort.
- **Its work is checked by machines, then read once.** Its report is not proof: a claim that matters is run again.
- **Before a recipe is handed out,** a weak agent has tried it, in a worktree nobody merges; what it cost is in the log.

## Handing out a recipe

1. **The spec has the thing, in numbers.** If not, that is the first step, and the strong agent's.
2. **A worktree of its own,** from `main`. It has no `.env` and nobody else's files:

   ```sh
   git worktree add .claude/worktrees/<name> -b <name> origin/main
   cd .claude/worktrees/<name> && pnpm install --offline
   ```

3. **One sentence, to an agent started there** (`opencode`, or `claude --model sonnet`): "Build the enemy Hopper for Hex
   Defense. Begin with AGENTS.md. Commit nothing, and hand over as the recipe says." It needs a shell, for a recipe is
   mostly commands; the workers of `pnpm crew` have none, and are for reading and for plain edits.
4. **Then, in this order:** `pnpm check-lane <recipe> <name>` (nothing outside), `pnpm check` (green), the pictures it names
   (somebody looks), one reading of the change. What is wrong twice becomes a test.
5. **A draft pull request,** ready when that is done. `main` takes nothing that is not green.

## Side by side

When several workers build at once `[A]`:

- **Each has a worktree and files of its own,** named in its packet. Needs it a line elsewhere, it says so in its report;
  the master writes it.
- **Shared pages are the master's:** the plan, its log, the architecture and product pages, `questions.md`. A worker
  returns the sentences it proposes.
- **The plan before the code.** A worker first returns how it will build and what in the packet does not hold; it builds
  after the master's word.
- **A branch and a draft pull request for each,** named after the packet, from the first step that holds. The worker
  commits there whenever a step holds and `pnpm check` passes; the commits are squashed at the merge, so none has to be
  a story of its own. The master looks through what is new for anything private, for the repository is public, and
  pushes: `git push origin <branch>` works from any worktree.
- **CI does the long checks.** [A draft](development.md#what-ci-runs) hears back in a few minutes on what its change can
  break; a newer push stops the older run. The worker reads the answer itself: `gh pr checks <n>`,
  `gh run view <run> --log-failed`, `gh run download <run>` for pictures and traces. **A pull request that clashes with
  its base is not checked at all,** and nothing says so: after each push `gh pr view <n> --json mergeable`.
- **Here, only what one is working on:** [the agent's loop](development.md#the-agents-loop), a test file, one walk by
  name. A suite that opens a browser goes through one lock, for two at once run out of time and look like faults:
  `flock /tmp/toheplay-browsers.lock <command>`. The loop's own browser needs none; a form and its browser take about
  1.6 GB, so three or four at once are what this machine has room for.
- **The lockfile one at a time,** and only with a packet that allows it.
- **Together, early:** `gh workflow run ci.yml --ref main -f together=true` joins all open pull requests, those of
  forks left out, and checks the result. The master asks for it when a branch reached something others stand on, and
  before the first of them is merged. What does not join is named with its files.
- **They come in one after the other.** The master reads the change, joins `main` into it, has a second reader where the
  tier asks for one, and marks it ready: then everything runs. Green, and with the owner's word, it is squashed, and
  `main` is joined into the branches that are left, by a merge and never by a rebase: nothing is pushed over.
- **A packet a player sees ends with a look around** (owner, 2027-01-01: "bên cạnh việc phát triển thì bạn luôn review
  vài cải thiện hình ảnh đồ họa trông mềm mại, màu sắc hài hòa, thu hút hơn nhé", beside developing, always review a few
  improvements of the pictures: softer, in harmony, more attractive). The worker takes pictures of the screens it
  touched and of those beside them, mends what is small, and names the rest for the plan.
- **What came in goes to `uat`** ([uat](development.md#uat)): the master brings it there, plays what is new as a player
  would, and tells the owner what to try.

**On top of a branch that is not merged yet.** One step, not a tower: the pull request's base is that branch. After the
squash of the lower one a plain merge of `main` runs into conflicts, for `main` has the same change in another commit.
So first `main` goes into the lower branch, before it is squashed; afterwards, on the upper one:

```sh
git merge origin/<lower>                       # its last commits
git diff --quiet origin/main origin/<lower> \
  && git merge -s ours --no-edit origin/main   # only if the two are the same files: they are one change
gh pr edit <n> --base main
```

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

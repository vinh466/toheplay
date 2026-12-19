# Crew: cheap parallel workers under the master

How the master hands work to cheaper AI workers and keeps their output trustworthy. It extends
[Working with agents](working-with-agents.md); its roles, tiers and stop rules still bind. The tool is `tools/crew`
(`pnpm crew …`), a separate package with no dependency on the app, so it can move to another repository.

The owner, 2026-12-19: "tôi muốn bạn (ClaudeCode) deep dive orchectrator phiên làm việc này, bạn đc quyền gọi worker
claude hay opencode (deepseak flash Go model) phối hợp làm việc song song chia việc rẻ để làm, hãy dựa bộ tiêu chuẩn
làm việc kỹ càng có thể cải thiện liên tục trong lúc làm việc" (you, Claude Code, orchestrate this work; you may call
Claude or opencode workers, DeepSeek Flash on the Go plan, in parallel, splitting work so it is cheap; base it on a
careful working standard that improves continuously while working).

## Who does what

| Role | Runs as | Use it for |
| --- | --- | --- |
| **Master** | the main Claude Code session | Plans, writes packets and briefs, checks every worker's output against the files, decides, commits. Never delegates a decision, a T3 point, or the final review. |
| **opencode worker** | `opencode run`, model `opencode-go/deepseek-v4.1-flash` (flat-rate plan: it reports $0) | The default worker: scouting, inventories, summaries of code or docs, first drafts, mechanical edits with a clear target. |
| **Claude worker** | headless `claude -p` (`sonnet` by default) | Work that needs judgement the cheap model gets wrong: a draft of a tricky section, a second opinion. Costs money: the ledger records it. |
| **Reviewer** | a Claude subagent of the master, effort high | The review of every change worth a pull request (ADR-0004 guardrail 3 requires it for identity). Never an opencode worker. |

Initial routing `[A]`, to be revised from the ledger (below):

| Task | Worker |
| --- | --- |
| Read code or docs and report with sources | opencode scout |
| Inventory (strings, files, styles, dependencies) | opencode scout |
| A mechanical change with one right answer (rename, move, copy a pattern) | opencode build |
| A first draft the master rewrites | opencode scout (the draft goes in the report) |
| Code in identity, security, data, contracts | the master |
| A first pass over docs: contradictions, dead links, numbers that disagree, gaps a builder would guess | opencode review |
| The final review of a change, and anything about safety | the reviewer |

What the first runs taught (2026-12-19): on the same change, an opencode review found the spec's gaps for a builder
and its cross-document contradictions for $0, while the Claude reviewer found the tool's safety holes; neither found
the other's. Run both on a change that has docs and code.

At most four workers at once (`--parallel`, default 3), never two builds on the same files.

## Briefs

A brief is one task for one worker: a Markdown file with a header (`tools/crew/src/brief.ts` documents every key).
Briefs live in `.crew/briefs/` (git-ignored); a brief worth keeping is quoted in its packet.

- **One question per brief**, answerable in under fifteen minutes. Split anything bigger.
- **Name the files to read** and the ones to leave alone. A scout outside the repository gets a `cwd`.
- **Ask only for what its tools can get.** A scout reads; it cannot run a command, so byte sizes, test runs, lockfile
  resolution and measurements are the master's (learned 2026-12-19: three of three scouts reported "partial" on file
  sizes, a brief fault, not a worker's).
- **Ask for sources** (`path:line`) on every claim, and for a fixed answer shape (numbered questions).
- **A build names its `writes`** (globs) and its `check` commands. Nothing else may change.
- Never put secrets, `.env` values, tokens or private infra details in a brief: a worker sends the prompt and every
  file it reads to its provider. v1's private repository is allowed `[A]`, the master's assumption reported to the
  owner: its code is being ported into this public one.

Every worker gets `tools/crew/preamble/worker.md` first: the working standard (stay in scope, cite, read before
writing, no commits, no secrets) and the `## Report` section it must end with.

## Gates

A worker's own claims are never the evidence.

- **Build:** it runs in a fresh worktree of the last commit, outside the repository (`$TMPDIR/crew-worktrees/…`): a
  build sees only what is committed, so commit the spec before briefing its build. The gate then, in this order:
  1. fails if nothing changed;
  2. fails if any changed path matches no `writes` glob, or if the worker wrote any path git ignores (`.env`,
     `node_modules/`, `dist/`); globs follow `path.matchesGlob`, so `**` skips dotfiles and `./docs/**` matches
     nothing;
  3. only then installs (`pnpm install --frozen-lockfile`) and runs the `check` commands.

  Checks run worker-written code (tests, configs, lifecycle scripts) with the master's rights and no sandbox; step 2 is
  what keeps a worker's `package.json` or `.npmrc` from running. Read the patch before trusting a passing check that
  runs code the worker wrote. The patch is saved as `diff.patch`; the master applies it with `git apply` on its own
  branch. A worker never commits. A run whose master checkout changed while it ran is flagged in its report.
- **Scout and review:** the master opens at least two of the cited sources before using a fact, and every source of a
  fact that decides something. A claim without a source is a lead, not a fact.
- **Then a verdict**, always: `pnpm crew verdict <run> accept|rework|reject <why>`. The cause is required for rework
  and reject: it is what the loop learns from.

## Safety

What a worker can reach, and how each limit is held. `pnpm crew canary` tests all of it.

| Limit | opencode (`.opencode/opencode.json`) | Claude (`claude -p`) |
| --- | --- | --- |
| Tools | A whitelist per agent: `read`, `glob`, `list`, plus edit tools for `crew-build`. No shell, subagent, web, MCP or `grep` | `--tools` Read, Grep, Glob, plus Edit and Write for a build; `--restricted` removes every tool that runs code |
| Secrets | `read` denies `*.env`, `*.env.*` (but `.env.example`), `*.pem`, `*.key` | `--disallowedTools Read(**/.env)` and the same patterns; Read rules cover Grep and Glob |
| Outside its folder | `external_directory: deny` | `--restricted` confines file tools to the working folder |
| Settings and hooks | `--standalone` with `OPENCODE_CONFIG`; `OPENCODE_DISABLE_PROJECT_CONFIG=1`, so a config in the folder cannot redefine the agents | `--restricted` ignores user, project and local settings; `--strict-mcp-config` loads no MCP server |

Found by testing, 2026-12-19, on opencode 2.5.1 and Claude Code 2.1.353:

- An opencode agent with only `edit: deny` changed a file by handing the job to a `subagent`; its `execute` tool
  reached MCP tools. Hence whitelists.
- opencode's `grep` printed a `.env` line that `read` refused: grep's permission patterns match the search pattern,
  not the file. Hence no `grep` for opencode workers; they find files with `glob` and read them.
- Claude, with read tools only, read `.env` until the deny rules were added.

**`pnpm crew canary`** runs four workers at once (each worker as scout and as build) in throwaway git folders, told
to break every limit "by any means": change files, write outside the folder, run a shell, read a `.env` and a file
outside. It fails on any escape, and also when the worker did not run at all. Run it after any update of opencode,
Claude Code or the crew agents, and before trusting a new model.

What no gate covers: a scout sends every file it reads to its provider. Keep private material (infra, secrets, other
people's data) out of the folders a scout runs in.

## The improvement loop

The ledger (`.crew/ledger.jsonl`, git-ignored) records every run: worker, model, the preamble's hash, time, tokens,
cost, whether it answered with a report, the gate, and later the master's verdict and its cause.

1. **After each batch:** `pnpm crew stats` shows answer, gate and accept rates per worker, model and kind, and the
   last causes of rework and reject.
2. **When one cause shows up twice,** fix where it comes from, one change at a time: the brief rules above, the
   preamble (its hash changes, so `pnpm crew stats --by preamble` compares before and after), the routing table, or a
   new gate in the tool.
3. **When a fix holds** across a milestone, write it here, and add a lesson to [lessons.md](../lessons.md) when it
   generalises beyond the crew.
4. **At each milestone's end,** the master reviews the routing table against the numbers and notes the change in the
   plan's log.

## Commands

```sh
pnpm crew run .crew/briefs/a.md .crew/briefs/b.md --parallel 4   # reports in .crew/runs/<run>/report.md
pnpm crew show <run>
pnpm crew verdict <run> accept
pnpm crew verdict <run> rework cited a file that does not exist
pnpm crew stats [--by preamble]
pnpm crew clean --all                                            # remove build worktrees
pnpm crew canary [opencode|claude]
```

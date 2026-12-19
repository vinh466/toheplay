// One run: brief → prompt → worker (in a fresh worktree for a build) → gate → report, run folder and ledger line.
// Nothing here commits, pushes or applies a worker's change: the master reads the report and the patch, and decides.
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import type { Brief } from './brief.ts';
import { type GateResult, runGate, scopeOf, worktreeStatus } from './gate.ts';
import { appendLedger, type RunEntry } from './ledger.ts';
import { runProcess } from './process.ts';
import { claudeWorker } from './workers/claude.ts';
import { opencodeWorker } from './workers/opencode.ts';
import type { Worker, WorkerResult } from './workers/types.ts';

export interface Crew {
  // The repository root; `.crew/` lives under it.
  readonly root: string;
  readonly preamblePath: string;
}

// Run ids are made by newRunId; anything else given on the command line is refused, so `clean` never removes a
// worktree crew did not make.
export const RUN_ID = /^[a-z0-9][a-z0-9-]{0,62}-\d{8}-\d{6}-[a-z0-9]{1,4}$/;

export function crewPaths(crew: Crew) {
  const state = join(crew.root, '.crew');
  const repo = `${basename(crew.root)}-${createHash('sha256').update(crew.root).digest('hex').slice(0, 8)}`;
  return {
    state,
    runs: join(state, 'runs'),
    // Outside the repository, so a build's `../..` is not the master's checkout.
    worktrees: join(tmpdir(), 'crew-worktrees', repo),
    ledger: join(state, 'ledger.jsonl'),
  };
}

const WORKERS: Record<Brief['worker'], Worker> = { opencode: opencodeWorker, claude: claudeWorker };

export function newRunId(briefId: string, now = new Date()): string {
  const stamp = now.toISOString().replace(/[-:]/g, '').replace('T', '-').slice(0, 15);
  return `${briefId}-${stamp}-${Math.random().toString(36).slice(2, 6)}`;
}

export function buildPrompt(brief: Brief, preamble: string): string {
  const scope =
    brief.kind === 'build'
      ? [
          'Your working folder is a fresh git worktree of the repository at its last commit. Change only files matching:',
          ...brief.writes.map((pattern) => `- \`${pattern}\``),
          brief.checks.length > 0
            ? `After you stop, the master runs: ${brief.checks.map((check) => `\`${check}\``).join('; ')}.`
            : '',
          'You cannot run a shell: read, then edit.',
        ]
      : ['Do not change any file. Read and report only.'];
  return [preamble.trim(), '', `# Brief: ${brief.id} (${brief.kind})`, '', ...scope, '', brief.body].join('\n');
}

const REPORT_HEADING = /^## Report\b/m;

async function makeWorktree(crew: Crew, runId: string): Promise<string> {
  const path = join(crewPaths(crew).worktrees, runId);
  const ran = await runProcess('git', ['worktree', 'add', '--detach', path, 'HEAD'], {
    cwd: crew.root,
    timeoutSeconds: 120,
  });
  if (ran.code !== 0) throw new Error(`git worktree add failed: ${ran.stderr.trim()}`);
  return path;
}

async function installFor(worktree: string): Promise<void> {
  // The checks run in the worktree, which has no node_modules: install from the store, offline when it can.
  const ran = await runProcess('pnpm', ['install', '--frozen-lockfile', '--prefer-offline', '--silent'], {
    cwd: worktree,
    timeoutSeconds: 600,
  });
  if (ran.code !== 0) throw new Error(`pnpm install failed in ${worktree}: ${ran.stderr.trim().slice(-500)}`);
}

async function savePatch(worktree: string, path: string): Promise<void> {
  const added = await runProcess('git', ['add', '-A'], { cwd: worktree, timeoutSeconds: 60 });
  if (added.code !== 0) throw new Error(`git add failed: ${added.stderr.trim()}`);
  const diff = await runProcess('git', ['diff', '--cached', '--binary', 'HEAD'], { cwd: worktree, timeoutSeconds: 60 });
  if (diff.code !== 0) throw new Error(`git diff failed: ${diff.stderr.trim()}`);
  writeFileSync(path, diff.stdout);
}

// The master's checkout, as git sees it: a build that changes it escaped its worktree.
async function checkoutState(root: string): Promise<string> {
  const ran = await runProcess('git', ['status', '--porcelain=v1', '-uall', '-z'], { cwd: root, timeoutSeconds: 60 });
  return createHash('sha256').update(ran.stdout).digest('hex');
}

function renderReport(
  brief: Brief,
  runId: string,
  result: WorkerResult,
  gate: GateResult | undefined,
  problems: readonly string[],
): string {
  const lines = [
    `# ${runId}`,
    '',
    `- worker: ${brief.worker} ${result.model}, kind ${brief.kind}`,
    `- time: ${Math.round(result.durationMs / 1000)} s; tokens in ${result.tokens.input}, out ${result.tokens.output}, cache read ${result.tokens.cacheRead}; cost $${result.costUsd.toFixed(4)}`,
    `- worker status: ${result.ok ? 'answered' : `failed (${result.error})`}`,
  ];
  for (const problem of problems) lines.push(`- **${problem}**`);
  if (gate !== undefined) {
    lines.push(`- gate: ${gate.passed ? 'PASSED' : `FAILED (${gate.reason})`}; ${gate.changed.length} path(s) changed`);
    if (gate.ignored.length > 0) lines.push(`- ignored paths written: ${gate.ignored.join(', ')}`);
    if (gate.outside.length > 0) lines.push(`- outside "writes": ${gate.outside.join(', ')}`);
    for (const check of gate.checks) {
      lines.push(`- check \`${check.command}\`: ${check.timedOut ? 'timed out' : `exit ${check.code}`}`);
      if (check.code !== 0) lines.push('', '```text', check.tail, '```');
    }
  }
  lines.push('', '---', '', result.text === '' ? '(no answer)' : result.text, '');
  return lines.join('\n');
}

export interface RunOutcome {
  readonly runId: string;
  readonly folder: string;
  readonly entry: RunEntry;
}

export async function runBrief(crew: Crew, brief: Brief, briefText: string): Promise<RunOutcome> {
  const paths = crewPaths(crew);
  const runId = newRunId(brief.id);
  const folder = join(paths.runs, runId);
  if (existsSync(folder)) throw new Error(`${runId} exists already`);
  mkdirSync(folder, { recursive: true });
  mkdirSync(paths.worktrees, { recursive: true });
  const preamble = readFileSync(crew.preamblePath, 'utf8');
  const prompt = buildPrompt(brief, preamble);
  writeFileSync(join(folder, 'brief.md'), briefText);
  writeFileSync(join(folder, 'prompt.md'), prompt);

  const startedAt = new Date().toISOString();
  const worktree = brief.kind === 'build' ? await makeWorktree(crew, runId) : undefined;
  const cwd = worktree ?? brief.cwd ?? crew.root;
  if (!existsSync(cwd)) throw new Error(`${brief.id}: cwd ${cwd} does not exist`);
  const before = worktree === undefined ? [] : await worktreeStatus(worktree);
  const checkoutBefore = await checkoutState(crew.root);

  const worker = WORKERS[brief.worker];
  const result = await worker.run({
    runId,
    kind: brief.kind,
    model: brief.model,
    cwd,
    prompt,
    timeoutSeconds: brief.timeoutSeconds,
    eventsPath: join(folder, 'events.jsonl'),
    configPath: join(crew.root, '.opencode', 'opencode.json'),
  });

  // From here on the worker has run (and may have cost money): whatever fails, the run is reported and in the ledger.
  const problems: string[] = [];
  let gate: GateResult | undefined;
  try {
    if (worktree !== undefined) {
      const scope = scopeOf(before, await worktreeStatus(worktree), brief.writes);
      gate = await runGate(scope, worktree, brief.checks, brief.timeoutSeconds, () => installFor(worktree));
      await savePatch(worktree, join(folder, 'diff.patch'));
    }
  } catch (error) {
    problems.push(`gate error: ${error instanceof Error ? error.message : String(error)}`);
    gate = gate ?? { changed: [], ignored: [], outside: [], checks: [], passed: false, reason: 'gate error' };
  }
  // The master may be editing while a worker runs, so a change here is a warning to look, not proof of an escape.
  if ((await checkoutState(crew.root)) !== checkoutBefore) {
    problems.push('the main checkout changed during this run: check that the worker did not write there');
  }

  writeFileSync(join(folder, 'report.md'), renderReport(brief, runId, result, gate, problems));
  const entry: RunEntry = {
    type: 'run',
    runId,
    briefId: brief.id,
    kind: brief.kind,
    worker: brief.worker,
    model: result.model,
    preamble: createHash('sha256').update(preamble).digest('hex').slice(0, 12),
    startedAt,
    durationMs: result.durationMs,
    tokens: result.tokens,
    costUsd: result.costUsd,
    toolCalls: result.toolCalls,
    ok: result.ok,
    error: result.error,
    reportFound: REPORT_HEADING.test(result.text),
    gate:
      gate === undefined
        ? undefined
        : { passed: gate.passed, changed: gate.changed.length, outside: gate.outside.length },
  };
  writeFileSync(join(folder, 'result.json'), `${JSON.stringify(entry, null, 2)}\n`);
  appendLedger(paths.ledger, entry);
  return { runId, folder, entry };
}

// Runs briefs with at most `parallel` at once (the guide's cap is four workers).
export async function runMany(
  crew: Crew,
  briefs: readonly { brief: Brief; text: string }[],
  parallel: number,
  onDone: (outcome: RunOutcome | { briefId: string; error: string }) => void,
): Promise<void> {
  const queue = [...briefs];
  const lanes = Array.from({ length: Math.min(parallel, queue.length) }, async () => {
    for (let next = queue.shift(); next !== undefined; next = queue.shift()) {
      try {
        onDone(await runBrief(crew, next.brief, next.text));
      } catch (error) {
        onDone({ briefId: next.brief.id, error: error instanceof Error ? error.message : String(error) });
      }
    }
  });
  await Promise.all(lanes);
}

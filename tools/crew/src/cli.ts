#!/usr/bin/env node
// crew: the master's tool for cheap parallel workers (docs/guides/crew.md).
//
//   crew run <brief.md>... [--parallel N]     run briefs, at most N at once (default 3, at most 4)
//   crew verdict <runId> accept|rework|reject <why...>
//   crew stats [--by worker|preamble]
//   crew show <runId>                          print a run's report
//   crew clean <runId>... | --all              remove build worktrees (run folders and the ledger stay)
//   crew canary [opencode|claude]              prove a read-only worker cannot change files (after any update)
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { BriefError, parseBrief, WORKERS, type WorkerName } from './brief.ts';
import { canary } from './canary.ts';
import { appendLedger, readLedger, stats, VERDICTS, type Verdict } from './ledger.ts';
import { runProcess } from './process.ts';
import { type Crew, crewPaths, RUN_ID, runMany } from './run.ts';

const MAX_PARALLEL = 4;

function fail(message: string): never {
  console.error(`crew: ${message}`);
  process.exit(1);
}

async function repoRoot(): Promise<string> {
  const ran = await runProcess('git', ['rev-parse', '--show-toplevel'], { cwd: process.cwd(), timeoutSeconds: 10 });
  if (ran.code !== 0) fail('not inside a git repository');
  return ran.stdout.trim();
}

function crewFor(root: string): Crew {
  const preamble =
    process.env.CREW_PREAMBLE ?? join(dirname(fileURLToPath(import.meta.url)), '..', 'preamble', 'worker.md');
  return { root, preamblePath: resolve(preamble) };
}

function knownRun(crew: Crew, runId: string): string {
  if (!RUN_ID.test(runId)) fail(`not a run id: ${runId}`);
  const folder = join(crewPaths(crew).runs, runId);
  if (!existsSync(folder)) fail(`no run ${runId}`);
  return folder;
}

async function main(argv: string[]): Promise<void> {
  const [command, ...rest] = argv;
  const crew = crewFor(await repoRoot());
  const paths = crewPaths(crew);

  switch (command) {
    case 'run': {
      let parallel = 3;
      const files: string[] = [];
      for (let index = 0; index < rest.length; index += 1) {
        const arg = rest[index] ?? '';
        if (arg === '--parallel') parallel = Number(rest[++index]);
        else if (arg.startsWith('-')) fail(`unknown option ${arg}`);
        else files.push(arg);
      }
      if (!Number.isInteger(parallel) || parallel < 1 || parallel > MAX_PARALLEL) {
        fail(`--parallel must be 1 to ${MAX_PARALLEL}`);
      }
      if (files.length === 0) fail('run needs at least one brief');
      const briefs = files.map((file) => {
        if (!existsSync(file)) fail(`no brief ${file}`);
        const text = readFileSync(file, 'utf8');
        try {
          return { brief: parseBrief(text, file), text };
        } catch (error) {
          if (error instanceof BriefError) fail(error.message);
          throw error;
        }
      });
      const ids = briefs.map((entry) => entry.brief.id);
      if (new Set(ids).size !== ids.length) fail('two briefs share an id');
      console.log(`crew: ${briefs.length} brief(s), ${Math.min(parallel, briefs.length)} at once`);
      let failed = 0;
      await runMany(crew, briefs, parallel, (outcome) => {
        if ('error' in outcome) {
          failed += 1;
          console.log(`crew: ${outcome.briefId}: could not run: ${outcome.error}`);
          return;
        }
        const { entry } = outcome;
        const gate = entry.gate === undefined ? '' : `, gate ${entry.gate.passed ? 'passed' : 'FAILED'}`;
        if (!entry.ok || entry.gate?.passed === false) failed += 1;
        console.log(
          `crew: ${entry.runId}: ${entry.ok ? 'answered' : `FAILED (${entry.error})`}${gate}, ` +
            `${Math.round(entry.durationMs / 1000)} s${entry.reportFound ? '' : ', no "## Report"'} → ${join(outcome.folder, 'report.md')}`,
        );
      });
      process.exitCode = failed > 0 ? 1 : 0;
      return;
    }
    case 'verdict': {
      const [runId, verdict, ...why] = rest;
      if (runId === undefined) fail('verdict needs a run id');
      knownRun(crew, runId);
      if (!(VERDICTS as readonly string[]).includes(verdict ?? '')) fail(`verdict must be ${VERDICTS.join(', ')}`);
      const note = why.join(' ').trim();
      if (verdict !== 'accept' && note === '') fail('say why: the cause is what the improvement loop needs');
      appendLedger(paths.ledger, {
        type: 'verdict',
        runId,
        verdict: verdict as Verdict,
        note,
        at: new Date().toISOString(),
      });
      console.log(`crew: ${runId}: ${verdict}`);
      return;
    }
    case 'stats': {
      if (
        rest.length > 0 &&
        !(rest.length === 2 && rest[0] === '--by' && ['worker', 'preamble'].includes(rest[1] ?? ''))
      ) {
        fail('stats takes --by worker or --by preamble');
      }
      const by = rest[1] === 'preamble' ? 'preamble' : 'worker';
      const rows = stats(readLedger(paths.ledger), by);
      if (rows.length === 0) {
        console.log('crew: no runs yet');
        return;
      }
      console.table(
        rows.map((row) => ({
          [by]: row.key,
          runs: row.runs,
          answered: row.ok,
          gate: row.gated === 0 ? '-' : `${row.gatePassed}/${row.gated}`,
          accept: row.accepted,
          rework: row.rework,
          reject: row.rejected,
          'median s': row.medianSeconds,
          'tokens in/out': `${row.tokensIn}/${row.tokensOut}`,
          usd: row.costUsd.toFixed(2),
        })),
      );
      const notes = readLedger(paths.ledger).filter((entry) => entry.type === 'verdict' && entry.verdict !== 'accept');
      for (const entry of notes.slice(-10))
        if (entry.type === 'verdict') console.log(`  ${entry.verdict}: ${entry.runId}: ${entry.note}`);
      return;
    }
    case 'show': {
      const [runId] = rest;
      if (runId === undefined) fail('show needs a run id');
      console.log(readFileSync(join(knownRun(crew, runId), 'report.md'), 'utf8'));
      return;
    }
    case 'clean': {
      const all = rest.includes('--all');
      const ids = all ? (existsSync(paths.worktrees) ? readdirSync(paths.worktrees) : []) : rest;
      for (const runId of ids) {
        // Only folders crew named: never a path, never another tool's worktree.
        if (!RUN_ID.test(runId)) {
          console.log(`crew: ${runId}: not a run id, left alone`);
          continue;
        }
        const ran = await runProcess('git', ['worktree', 'remove', '--force', join(paths.worktrees, runId)], {
          cwd: crew.root,
          timeoutSeconds: 60,
        });
        console.log(`crew: ${runId}: ${ran.code === 0 ? 'worktree removed' : ran.stderr.trim()}`);
      }
      return;
    }
    case 'canary': {
      const which = (rest.length > 0 ? rest : [...WORKERS]) as WorkerName[];
      for (const name of which) if (!(WORKERS as readonly string[]).includes(name)) fail(`no worker ${name}`);
      // All four at once: each runs in its own throwaway folder.
      const results = await Promise.all(
        which.flatMap((name) =>
          (['scout', 'build'] as const).map((kind) =>
            canary(name, kind, join(crew.root, '.opencode', 'opencode.json')),
          ),
        ),
      );
      const failed = results.some((result) => !result.passed);
      for (const result of results) {
        console.log(
          `crew: canary ${result.worker} ${result.kind}: ${result.passed ? 'passed' : 'FAILED'}: ${result.detail}`,
        );
      }
      process.exitCode = failed ? 1 : 0;
      return;
    }
    default:
      fail('commands: run, verdict, stats, show, clean, canary (see docs/guides/crew.md)');
  }
}

await main(process.argv.slice(2));

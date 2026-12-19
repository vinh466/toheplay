// The ledger: one JSON line per run and per verdict, in `.crew/ledger.jsonl` (git-ignored). It is the raw record the
// improvement loop reads (`crew stats`); what is learned from it goes into docs/guides/crew.md, not here.
import { appendFileSync, existsSync, readFileSync } from 'node:fs';
import type { Kind, WorkerName } from './brief.ts';

export interface RunEntry {
  readonly type: 'run';
  readonly runId: string;
  readonly briefId: string;
  readonly kind: Kind;
  readonly worker: WorkerName;
  readonly model: string;
  // The first 12 hex characters of the preamble's SHA-256, so a change to the standard can be measured.
  readonly preamble: string;
  readonly startedAt: string;
  readonly durationMs: number;
  readonly tokens: { readonly input: number; readonly output: number; readonly cacheRead: number };
  readonly costUsd: number;
  readonly toolCalls: number | undefined;
  readonly ok: boolean;
  readonly error: string | undefined;
  readonly reportFound: boolean;
  readonly gate: { readonly passed: boolean; readonly changed: number; readonly outside: number } | undefined;
}

export const VERDICTS = ['accept', 'rework', 'reject'] as const;
export type Verdict = (typeof VERDICTS)[number];

export interface VerdictEntry {
  readonly type: 'verdict';
  readonly runId: string;
  readonly verdict: Verdict;
  // Why, in a few words: the cause is what the improvement loop needs.
  readonly note: string;
  readonly at: string;
}

export type LedgerEntry = RunEntry | VerdictEntry;

export function appendLedger(path: string, entry: LedgerEntry): void {
  appendFileSync(path, `${JSON.stringify(entry)}\n`);
}

export function readLedger(path: string): LedgerEntry[] {
  if (!existsSync(path)) return [];
  // A line cut short (a crash mid-write) is skipped, not fatal: the rest of the record still counts.
  const entries: LedgerEntry[] = [];
  for (const line of readFileSync(path, 'utf8').split('\n')) {
    if (line.trim() === '') continue;
    try {
      entries.push(JSON.parse(line) as LedgerEntry);
    } catch {
      // skipped
    }
  }
  return entries;
}

export interface StatsRow {
  readonly key: string;
  readonly runs: number;
  readonly ok: number;
  readonly gatePassed: number;
  readonly gated: number;
  readonly accepted: number;
  readonly rework: number;
  readonly rejected: number;
  readonly medianSeconds: number;
  readonly tokensIn: number;
  readonly tokensOut: number;
  readonly costUsd: number;
}

function median(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? (sorted[middle] ?? 0) : ((sorted[middle - 1] ?? 0) + (sorted[middle] ?? 0)) / 2;
}

// One row per worker/model/kind (or per preamble version), with the master's latest verdict for each run.
export function stats(entries: readonly LedgerEntry[], by: 'worker' | 'preamble' = 'worker'): StatsRow[] {
  const verdicts = new Map<string, Verdict>();
  for (const entry of entries) if (entry.type === 'verdict') verdicts.set(entry.runId, entry.verdict);
  const groups = new Map<string, RunEntry[]>();
  for (const entry of entries) {
    if (entry.type !== 'run') continue;
    const key = by === 'worker' ? `${entry.worker} ${entry.model} ${entry.kind}` : `${entry.preamble} ${entry.kind}`;
    groups.set(key, [...(groups.get(key) ?? []), entry]);
  }
  return [...groups.entries()]
    .map(([key, runs]) => ({
      key,
      runs: runs.length,
      ok: runs.filter((run) => run.ok).length,
      gated: runs.filter((run) => run.gate !== undefined).length,
      gatePassed: runs.filter((run) => run.gate?.passed === true).length,
      accepted: runs.filter((run) => verdicts.get(run.runId) === 'accept').length,
      rework: runs.filter((run) => verdicts.get(run.runId) === 'rework').length,
      rejected: runs.filter((run) => verdicts.get(run.runId) === 'reject').length,
      medianSeconds: Math.round(median(runs.map((run) => run.durationMs)) / 1000),
      tokensIn: runs.reduce((sum, run) => sum + run.tokens.input, 0),
      tokensOut: runs.reduce((sum, run) => sum + run.tokens.output, 0),
      costUsd: runs.reduce((sum, run) => sum + run.costUsd, 0),
    }))
    .sort((a, b) => a.key.localeCompare(b.key));
}

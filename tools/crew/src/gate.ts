// What the master can trust without reading: a build changed something, every changed path (ignored files included)
// matches its `writes`, and its checks pass. The worker's own claims are never taken for this (docs/guides/crew.md,
// "Gates"). The scope is checked before anything runs: a check runs worker-written code, and an install runs
// worker-written lifecycle scripts, so neither runs on a change that left its scope.
import { matchesGlob } from 'node:path';
import { runProcess, runShell } from './process.ts';

export interface CheckResult {
  readonly command: string;
  readonly code: number | null;
  readonly timedOut: boolean;
  readonly tail: string;
}

export interface Scope {
  readonly changed: readonly string[];
  // Paths git ignores that the worker created or changed (`.env`, `node_modules/`, `dist/`): always outside.
  readonly ignored: readonly string[];
  readonly outside: readonly string[];
}

export interface GateResult extends Scope {
  readonly checks: readonly CheckResult[];
  readonly passed: boolean;
  // Why it failed, in a few words; undefined when it passed.
  readonly reason: string | undefined;
}

export function pathsOutside(changed: readonly string[], writes: readonly string[]): string[] {
  return changed.filter((path) => !writes.some((pattern) => matchesGlob(path, pattern)));
}

export interface StatusEntry {
  readonly status: string;
  readonly path: string;
}

// Parses `git status --porcelain=v1 -z`; a rename or copy contributes both its new and its old path.
export function parseStatus(stdout: string): StatusEntry[] {
  const entries: StatusEntry[] = [];
  const parts = stdout.split('\0').filter((part) => part !== '');
  for (let index = 0; index < parts.length; index += 1) {
    const part = parts[index] ?? '';
    const status = part.slice(0, 2);
    entries.push({ status, path: part.slice(3) });
    if (status.startsWith('R') || status.startsWith('C')) {
      index += 1;
      const source = parts[index];
      if (source !== undefined) entries.push({ status, path: source });
    }
  }
  return entries;
}

// Every path git sees as changed, added, deleted or ignored in the worktree.
export async function worktreeStatus(worktree: string): Promise<StatusEntry[]> {
  const ran = await runProcess('git', ['status', '--porcelain=v1', '-uall', '--ignored=matching', '-z'], {
    cwd: worktree,
    timeoutSeconds: 60,
  });
  if (ran.code !== 0) throw new Error(`git status failed in ${worktree}: ${ran.stderr}`);
  return parseStatus(ran.stdout);
}

// `before` is the worktree's status before the worker ran (a fresh worktree has none), so anything new is the worker's.
export function scopeOf(
  before: readonly StatusEntry[],
  after: readonly StatusEntry[],
  writes: readonly string[],
): Scope {
  const seen = new Set(before.map((entry) => `${entry.status} ${entry.path}`));
  const fresh = after.filter((entry) => !seen.has(`${entry.status} ${entry.path}`));
  const ignored = [...new Set(fresh.filter((entry) => entry.status === '!!').map((entry) => entry.path))].sort();
  const changed = [...new Set(fresh.filter((entry) => entry.status !== '!!').map((entry) => entry.path))].sort();
  return { changed, ignored, outside: [...ignored, ...pathsOutside(changed, writes)] };
}

function tail(text: string, lines = 30): string {
  return text.trim().split('\n').slice(-lines).join('\n');
}

// Runs the checks only on a change that stayed in scope; `prepare` (the install) runs just before them.
export async function runGate(
  scope: Scope,
  worktree: string,
  checks: readonly string[],
  timeoutSeconds: number,
  prepare: () => Promise<void>,
): Promise<GateResult> {
  if (scope.changed.length === 0 && scope.ignored.length === 0) {
    return { ...scope, checks: [], passed: false, reason: 'the worker changed nothing' };
  }
  if (scope.outside.length > 0) {
    return { ...scope, checks: [], passed: false, reason: 'paths outside "writes"; checks not run' };
  }
  const results: CheckResult[] = [];
  if (checks.length > 0) await prepare();
  for (const command of checks) {
    const ran = await runShell(command, worktree, timeoutSeconds);
    results.push({ command, code: ran.code, timedOut: ran.timedOut, tail: tail(`${ran.stdout}\n${ran.stderr}`) });
  }
  const failed = results.filter((check) => check.code !== 0).length;
  return {
    ...scope,
    checks: results,
    passed: failed === 0,
    reason: failed === 0 ? undefined : `${failed} check(s) failed`,
  };
}

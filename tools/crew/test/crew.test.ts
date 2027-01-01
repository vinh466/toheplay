import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { BriefError, parseBrief } from '../src/brief.ts';
import { parseStatus, pathsOutside, runGate, scopeOf } from '../src/gate.ts';
import { type LedgerEntry, type RunEntry, readLedger, stats } from '../src/ledger.ts';
import { runShell } from '../src/process.ts';
import { buildPrompt, newRunId, RUN_ID } from '../src/run.ts';
import { claudeTools } from '../src/workers/claude.ts';
import { parseOpencodeEvents } from '../src/workers/opencode.ts';

const BUILD = `---
id: tidy-copy
kind: build
worker: opencode
writes: apps/play/src/**
writes: docs/**
check: pnpm exec biome check
timeout: 600
---
Do the thing.
`;

describe('brief', () => {
  it('reads the header and the task; repeated keys make lists', () => {
    const brief = parseBrief(BUILD);
    expect(brief).toMatchObject({
      id: 'tidy-copy',
      kind: 'build',
      worker: 'opencode',
      writes: ['apps/play/src/**', 'docs/**'],
      checks: ['pnpm exec biome check'],
      timeoutSeconds: 600,
      body: 'Do the thing.',
    });
    expect(parseBrief('---\nid: look\nkind: scout\n---\nRead.').worker).toBe('opencode');
  });

  it('refuses what would let a worker do more than its kind allows, or is malformed', () => {
    const bad = [
      'no header',
      '---\nid: x\nkind: build\n---\nno writes',
      '---\nid: x\nkind: scout\nwrites: a/**\n---\nscouts do not write',
      '---\nid: x\nkind: build\nwrites: a\ncwd: /tmp\n---\nbuilds run in their worktree',
      '---\nid: x\nkind: scout\ncwd: relative\n---\ncwd must be absolute',
      '---\nid: Bad_Id\nkind: scout\n---\nid',
      '---\nid: x\nkind: deploy\n---\nkind',
      '---\nid: x\nkind: scout\nworker: gpt\n---\nworker',
      '---\nid: x\nkind: scout\ntimeout: 5\n---\ntimeout',
      '---\nid: x\nkind: scout\nmagic: on\n---\nunknown key',
      '---\nid: x\nid: y\nkind: scout\n---\ntwice',
      '---\nid: x\nkind: scout\n---\n',
      '---\nid: x\nkind: build\nwrites: ../outside/**\n---\nescapes',
      '---\nid: x\nkind: build\nwrites: /etc/**\n---\nabsolute',
      '---\nid: x\nkind: scout\nmodel: --dangerous\n---\nan option as a model',
    ];
    for (const text of bad) expect(() => parseBrief(text), text).toThrow(BriefError);
  });
});

describe('gate', () => {
  it('reads git status with renames, spaces and ignored files', () => {
    const stdout = ['R  new name.ts', 'old name.ts', '?? docs/a b.md', '!! .env', ' M apps/x.ts', ''].join('\0');
    expect(parseStatus(stdout).map((entry) => `${entry.status}|${entry.path}`)).toEqual([
      'R |new name.ts',
      'R |old name.ts',
      '??|docs/a b.md',
      '!!|.env',
      ' M|apps/x.ts',
    ]);
  });

  it('counts only what the worker added, and puts every ignored path outside the scope', () => {
    const before = parseStatus('!! node_modules/a.js\0');
    const after = parseStatus(['!! node_modules/a.js', '!! .env', '?? docs/x.md', ' M package.json', ''].join('\0'));
    expect(scopeOf(before, after, ['docs/**'])).toEqual({
      changed: ['docs/x.md', 'package.json'],
      ignored: ['.env'],
      outside: ['.env', 'package.json'],
    });
  });

  it('runs no check, and no install, on nothing or on a change outside its scope', async () => {
    let prepared = 0;
    const prepare = async () => {
      prepared += 1;
    };
    const none = await runGate({ changed: [], ignored: [], outside: [] }, '/tmp', ['false'], 30, prepare);
    expect(none).toMatchObject({ passed: false, reason: 'the worker changed nothing' });
    const out = await runGate({ changed: ['a'], ignored: [], outside: ['a'] }, '/tmp', ['true'], 30, prepare);
    expect(out).toMatchObject({ passed: false, checks: [] });
    expect(prepared).toBe(0);
    const ok = await runGate({ changed: ['a'], ignored: [], outside: [] }, '/tmp', ['true', 'exit 3'], 30, prepare);
    expect(ok).toMatchObject({ passed: false, reason: '1 check(s) failed' });
    expect(prepared).toBe(1);
  });

  it('lists every changed path that matches no "writes" pattern', () => {
    expect(
      pathsOutside(
        ['apps/play/src/a.ts', 'docs/x.md', 'package.json', 'apps/api/src/b.ts'],
        ['apps/play/src/**', 'docs/**'],
      ),
    ).toEqual(['package.json', 'apps/api/src/b.ts']);
  });
});

describe('workers', () => {
  it('reads opencode events: the answer, tokens, cost, tool calls and tool errors', () => {
    const stdout = [
      { type: 'step_start', part: { type: 'step-start' } },
      { type: 'tool_use', part: { type: 'tool', state: { status: 'completed' } } },
      { type: 'tool_use', part: { type: 'tool', state: { status: 'error', error: 'denied' } } },
      {
        type: 'step_finish',
        part: { type: 'step-finish', tokens: { input: 100, output: 5, cache: { read: 7 } }, cost: 0 },
      },
      { type: 'text', part: { type: 'text', text: 'Answer.\n\n## Report\n- **Status:** done' } },
      { type: 'step_finish', part: { type: 'step-finish', tokens: { input: 3, output: 20 }, cost: 0.001 } },
    ]
      .map((event) => JSON.stringify(event))
      .concat(['not json'])
      .join('\n');
    const parsed = parseOpencodeEvents(stdout);
    expect(parsed.text).toContain('## Report');
    expect(parsed.tokens).toEqual({ input: 103, output: 25, cacheRead: 7 });
    expect(parsed.costUsd).toBeCloseTo(0.001);
    expect(parsed.toolCalls).toBe(2);
    expect(parsed.errors).toEqual(['denied']);
  });

  it('tells what the provider said when opencode fails, for it says so nowhere else', () => {
    const error = { type: 'provider.auth', message: 'Invalid credential', status: 401 };
    const parsed = parseOpencodeEvents(JSON.stringify({ type: 'error', error }));
    expect(parsed.errors).toEqual(['Invalid credential (401); `opencode auth login` signs in again']);
  });

  it('gives a Claude scout read tools only, and a build edit tools but never a shell', () => {
    expect(claudeTools('scout')).toEqual(['Read', 'Grep', 'Glob']);
    expect(claudeTools('review')).toEqual(['Read', 'Grep', 'Glob']);
    expect(claudeTools('build')).toEqual(['Read', 'Grep', 'Glob', 'Edit', 'Write']);
  });

  it('puts the standard first, then the scope the kind allows, then the task', () => {
    const prompt = buildPrompt(parseBrief(BUILD), 'STANDARD');
    expect(prompt.startsWith('STANDARD')).toBe(true);
    expect(prompt).toContain('`apps/play/src/**`');
    expect(prompt).toContain('`pnpm exec biome check`');
    expect(prompt.endsWith('Do the thing.')).toBe(true);
    expect(buildPrompt(parseBrief('---\nid: look\nkind: scout\n---\nRead.'), 'S')).toContain('Do not change any file.');
    expect(newRunId('look', new Date('2026-12-19T08:09:10Z'))).toMatch(/^look-20261219-080910-[a-z0-9]{1,4}$/);
  });
});

describe('process', () => {
  it('ends the whole process group on a timeout, even a grandchild holding the pipe', async () => {
    const started = Date.now();
    const ran = await runShell('sleep 30 & wait', '/tmp', 1);
    expect(ran.timedOut).toBe(true);
    expect(Date.now() - started).toBeLessThan(8000);
  }, 15_000);

  it('keeps a UTF-8 character whole when it spans two chunks', async () => {
    const ran = await runShell(`printf '\\xc4'; sleep 0.2; printf '\\x90\\xc3\\xa3 l\\xe1\\xba\\xa5y'`, '/tmp', 10);
    expect(ran.stdout).toBe('Đã lấy');
  });
});

describe('ledger', () => {
  it('skips a line cut short instead of failing', () => {
    const folder = mkdtempSync(join(tmpdir(), 'crew-ledger-'));
    const path = join(folder, 'ledger.jsonl');
    writeFileSync(path, '{"type":"verdict","runId":"a","verdict":"accept","note":"","at":"t"}\n{"type":"ru');
    expect(readLedger(path)).toHaveLength(1);
    rmSync(folder, { recursive: true });
  });

  it('accepts only run ids crew makes', () => {
    expect(RUN_ID.test(newRunId('look'))).toBe(true);
    expect(RUN_ID.test('../../.claude/worktrees/x')).toBe(false);
  });

  const run = (runId: string, worker: 'opencode' | 'claude', ok: boolean, durationMs: number): RunEntry => ({
    type: 'run',
    runId,
    briefId: runId,
    kind: 'scout',
    worker,
    model: worker === 'opencode' ? 'flash' : 'sonnet',
    preamble: 'abc',
    startedAt: '2026-12-19T00:00:00Z',
    durationMs,
    tokens: { input: 10, output: 2, cacheRead: 0 },
    costUsd: worker === 'claude' ? 0.5 : 0,
    toolCalls: 1,
    ok,
    error: ok ? undefined : 'x',
    reportFound: ok,
    gate: undefined,
  });

  it('groups runs by worker, model and kind, and counts the latest verdict of each run', () => {
    const entries: LedgerEntry[] = [
      run('a', 'opencode', true, 10_000),
      run('b', 'opencode', false, 30_000),
      run('c', 'opencode', true, 20_000),
      run('d', 'claude', true, 60_000),
      { type: 'verdict', runId: 'a', verdict: 'rework', note: 'no sources', at: 't' },
      { type: 'verdict', runId: 'a', verdict: 'accept', note: '', at: 't' },
      { type: 'verdict', runId: 'c', verdict: 'reject', note: 'invented a file', at: 't' },
    ];
    const [claude, opencode] = stats(entries);
    expect(opencode).toMatchObject({
      key: 'opencode flash scout',
      runs: 3,
      ok: 2,
      accepted: 1,
      rejected: 1,
      rework: 0,
    });
    expect(opencode?.medianSeconds).toBe(20);
    expect(claude).toMatchObject({ key: 'claude sonnet scout', runs: 1, costUsd: 0.5 });
    expect(stats(entries, 'preamble')[0]?.key).toBe('abc scout');
  });
});

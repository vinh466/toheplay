// A brief: one task for one worker, as a Markdown file with a small header (docs/guides/crew.md, "Briefs").
//
//   ---
//   id: port-v1-merge-block
//   kind: scout            scout (read only) | build (writes in its own worktree) | review (read only, a verdict)
//   worker: opencode       opencode | claude
//   model: opencode-go/deepseek-v4.1-flash
//   cwd: /abs/path         where a read-only worker runs; default the repository root
//   writes: docs/research/**        build only; repeatable; every changed path must match one
//   check: node scripts/check-docs.ts   repeatable; run in the worktree after a build
//   timeout: 900           seconds
//   ---
//   The task, in Markdown.
//
// No YAML library: the header is `key: value` lines, and repeated keys make lists.

export const KINDS = ['scout', 'build', 'review'] as const;
export type Kind = (typeof KINDS)[number];
export const WORKERS = ['opencode', 'claude'] as const;
export type WorkerName = (typeof WORKERS)[number];

export interface Brief {
  readonly id: string;
  readonly kind: Kind;
  readonly worker: WorkerName;
  readonly model: string | undefined;
  readonly cwd: string | undefined;
  readonly writes: readonly string[];
  readonly checks: readonly string[];
  readonly timeoutSeconds: number;
  readonly body: string;
}

const ID = /^[a-z0-9][a-z0-9-]{0,62}$/;
const LIST_KEYS = new Set(['writes', 'check']);
const KNOWN_KEYS = new Set(['id', 'kind', 'worker', 'model', 'cwd', 'writes', 'check', 'timeout']);
export const DEFAULT_TIMEOUT_SECONDS = 900;

export class BriefError extends Error {
  override name = 'BriefError';
}

export function parseBrief(text: string, source = 'brief'): Brief {
  const match = /^---\n([\s\S]*?)\n---\n?([\s\S]*)$/.exec(text.replace(/\r\n/g, '\n'));
  if (match === null) throw new BriefError(`${source}: no header between two --- lines`);
  const header = match[1] ?? '';
  const body = (match[2] ?? '').trim();
  const single = new Map<string, string>();
  const lists = new Map<string, string[]>();
  for (const [index, raw] of header.split('\n').entries()) {
    const line = raw.trim();
    if (line === '' || line.startsWith('#')) continue;
    const colon = line.indexOf(':');
    if (colon <= 0) throw new BriefError(`${source}: header line ${index + 1} is not "key: value"`);
    const key = line.slice(0, colon).trim();
    const value = line.slice(colon + 1).trim();
    if (!KNOWN_KEYS.has(key)) throw new BriefError(`${source}: unknown key "${key}"`);
    if (LIST_KEYS.has(key)) {
      lists.set(key, [...(lists.get(key) ?? []), value]);
    } else {
      if (single.has(key)) throw new BriefError(`${source}: "${key}" given twice`);
      single.set(key, value);
    }
  }

  const id = single.get('id') ?? '';
  if (!ID.test(id)) throw new BriefError(`${source}: id must be kebab-case, at most 63 characters`);
  const kind = single.get('kind') ?? '';
  if (!(KINDS as readonly string[]).includes(kind)) throw new BriefError(`${source}: kind must be ${KINDS.join(', ')}`);
  const worker = single.get('worker') ?? 'opencode';
  if (!(WORKERS as readonly string[]).includes(worker)) {
    throw new BriefError(`${source}: worker must be ${WORKERS.join(', ')}`);
  }
  const writes = lists.get('writes') ?? [];
  if (kind === 'build' && writes.length === 0) throw new BriefError(`${source}: a build needs at least one "writes"`);
  if (kind !== 'build' && writes.length > 0) throw new BriefError(`${source}: only a build may write`);
  if (
    writes.some((pattern) => pattern.startsWith('/') || pattern.startsWith('./') || pattern.split('/').includes('..'))
  ) {
    throw new BriefError(`${source}: "writes" are globs relative to the repository root, like apps/play/src/**`);
  }
  const model = single.get('model');
  if (model !== undefined && !/^[a-z0-9][a-z0-9._/:-]*$/i.test(model)) throw new BriefError(`${source}: bad model`);
  const cwd = single.get('cwd');
  if (cwd !== undefined && kind === 'build') throw new BriefError(`${source}: a build runs in its worktree, not a cwd`);
  if (cwd !== undefined && !cwd.startsWith('/')) throw new BriefError(`${source}: cwd must be an absolute path`);
  const timeout = Number(single.get('timeout') ?? DEFAULT_TIMEOUT_SECONDS);
  if (!Number.isInteger(timeout) || timeout < 30 || timeout > 7200) {
    throw new BriefError(`${source}: timeout must be whole seconds from 30 to 7200`);
  }
  if (body === '') throw new BriefError(`${source}: the task is empty`);

  return {
    id,
    kind: kind as Kind,
    worker: worker as WorkerName,
    model,
    cwd,
    writes,
    checks: lists.get('check') ?? [],
    timeoutSeconds: timeout,
    body,
  };
}

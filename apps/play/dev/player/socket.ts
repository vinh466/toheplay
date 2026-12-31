// Where the agent's browser of one worktree and target listens: a socket file only this user can open. Its name is short,
// for a socket's path may have no more than some hundred letters, and a worktree's alone is often longer.
import { createHash } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { tmpdir, userInfo } from 'node:os';
import { join } from 'node:path';
import { repoRoot } from '../place.ts';
import type { TargetName } from './target.ts';

export function socketFile(target: TargetName): string {
  const folder = process.env.XDG_RUNTIME_DIR || join(tmpdir(), `toheplay-${userInfo().uid}`);
  mkdirSync(folder, { recursive: true, mode: 0o700 });
  return join(folder, `toheplay-${target}-${createHash('sha256').update(repoRoot).digest('hex').slice(0, 12)}.sock`);
}

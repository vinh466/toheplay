// The note a form leaves in its worktree, `.dev/dev.json` (packet dev-form, V1): one worktree has one form, whoever
// starts how many. A note alone proves nothing, for its writer may have been killed and its pid be another program's
// by now. So a form runs when the one at the note's port says that it has the note's pid.
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { ask } from './ask.ts';
import { DEV_FILE } from './place.ts';

/** Where every form says its pid, from before it is ready. */
export const WHO = '/__dev/who';
/** A form that builds may answer late; one that takes longer than this is not well. */
const PATIENCE_MS = 15_000;

/** What the note says once the form is ready. */
export interface Where {
  readonly name: string;
  /** The players' origin. */
  readonly play: string;
  /** What a person opens. */
  readonly link: string;
  readonly databaseUrl: string;
}
export interface Note extends Partial<Where> {
  readonly pid: number;
  readonly port: number;
}

const read = (file: string): Note | undefined => {
  try {
    return JSON.parse(readFileSync(file, 'utf8')) as Note;
  } catch {
    return undefined;
  }
};

export function isAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    // Another user's: alive, and not ours.
    return (error as NodeJS.ErrnoException).code === 'EPERM';
  }
}

/** The form that runs in this worktree now, ready or not, or nothing. */
export async function whoRuns(file = DEV_FILE, patience = PATIENCE_MS): Promise<Note | undefined> {
  const note = read(file);
  if (!note || !isAlive(note.pid)) return undefined;
  const answer = await ask(`http://localhost:${note.port}${WHO}`, { patience }).catch(
    (error: NodeJS.ErrnoException) => {
      if (error.code !== 'ETIMEDOUT') return undefined;
      throw new Error(`pid ${note.pid} does not answer on port ${note.port}. If it is no "pnpm dev", remove ${file}`);
    },
  );
  return answer?.status === 200 && answer.body.trim() === String(note.pid) ? note : undefined;
}

/** Leaves the note, unless a form runs that has left one. Says whose it is now. */
export async function takeNote(mine: Note, file = DEV_FILE): Promise<Note> {
  mkdirSync(dirname(file), { recursive: true });
  for (;;) {
    try {
      // Only one of several can make it.
      writeFileSync(file, `${JSON.stringify(mine)}\n`, { flag: 'wx' });
      return mine;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error;
    }
    const left = read(file);
    const other = await whoRuns(file);
    if (other) return other;
    // Of one that is gone; but only if nobody was faster while we asked.
    if (read(file)?.pid === left?.pid) rmSync(file, { force: true });
  }
}

/** Two who find the same old note at once may both take it: the later one has it, and the other hears of it here. */
export function fillNote(mine: Note, where: Where, file = DEV_FILE): void {
  if (read(file)?.pid !== mine.pid) throw new Error('another "pnpm dev" took this worktree meanwhile');
  writeFileSync(file, `${JSON.stringify({ ...mine, ...where }, null, 2)}\n`);
}

export function dropNote(pid = process.pid, file = DEV_FILE): void {
  if (read(file)?.pid === pid) rmSync(file, { force: true });
}

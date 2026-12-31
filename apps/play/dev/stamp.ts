// What a folder's files look like now, as one line: another line means that something changed (packet dev-form, V3).
// Looking at every file's time costs a few milliseconds for a game; a watcher would cost what this machine has too few
// of, and could be behind. Names count too, so a file that went or was renamed is a change.
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

/** What a build makes or installs: never a source, at any depth. */
const MADE: ReadonlySet<string> = new Set(['node_modules', 'dist', '.turbo', 'coverage']);

/** Every file of a folder, in order. `except`: folders right below it that no build reads. */
function filesIn(folder: string, except: readonly string[]): string[] {
  const found: string[] = [];
  const walk = (path: string, isTop: boolean) => {
    for (const entry of readdirSync(path, { withFileTypes: true })) {
      if (MADE.has(entry.name) || (isTop && except.includes(entry.name))) continue;
      if (entry.isDirectory()) walk(join(path, entry.name), false);
      else found.push(join(path, entry.name));
    }
  };
  walk(folder, true);
  return found.sort();
}

export const stampOf = (folder: string, except: readonly string[] = []): string =>
  stampOfFiles(filesIn(folder, except));

/** By what the files say, not by when they were written: a change that is taken back is none. */
export function contentOf(folder: string, except: readonly string[] = []): string {
  const hash = createHash('sha256');
  for (const file of filesIn(folder, except)) hash.update(`${file}\n`).update(readFileSync(file));
  return hash.digest('hex');
}

/** The same for single files. One that goes between two looks is a change all the same. */
export const stampOfFiles = (files: readonly string[]): string =>
  files.map((file) => `${file} ${statSync(file, { throwIfNoEntry: false })?.mtimeMs ?? 'gone'}`).join('\n');

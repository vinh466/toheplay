// What a folder's files look like now, as one line: another line means that something changed (packet dev-form, V3).
// Looking at every file's time costs a few milliseconds for a game; a watcher would cost what this machine has too few
// of, and could be behind. Names count too, so a file that went or was renamed is a change.
import { readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

/** What a build makes or installs: never a source, at any depth. */
const MADE: ReadonlySet<string> = new Set(['node_modules', 'dist', '.turbo', 'coverage']);

/** `except`: folders right below `folder` that no build reads. */
export function stampOf(folder: string, except: readonly string[] = []): string {
  const seen: string[] = [];
  const walk = (path: string, isTop: boolean) => {
    for (const entry of readdirSync(path, { withFileTypes: true })) {
      if (MADE.has(entry.name) || (isTop && except.includes(entry.name))) continue;
      const at = join(path, entry.name);
      if (entry.isDirectory()) walk(at, false);
      // One that goes between the two looks is a change all the same.
      else seen.push(`${at} ${statSync(at, { throwIfNoEntry: false })?.mtimeMs ?? 'gone'}`);
    }
  };
  walk(folder, true);
  return seen.sort().join('\n');
}

/** The same for single files. */
export const stampOfFiles = (files: readonly string[]): string =>
  files.map((file) => `${file} ${statSync(file, { throwIfNoEntry: false })?.mtimeMs ?? 'gone'}`).join('\n');

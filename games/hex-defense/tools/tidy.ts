// A text of ours as the repository's formatter writes it, so a file that a tool makes passes the same check as one that a
// person wrote, and a level written again without a change is the same file.
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../../../', import.meta.url));

/** `path`, from the game's folder, says what kind of file it is. Nothing is read from there or written to it. */
export function tidy(path: string, text: string): string {
  const { status, stdout, stderr, error } = spawnSync(
    `${root}node_modules/.bin/biome`,
    ['check', '--write', `--stdin-file-path=games/hex-defense/${path}`],
    { cwd: root, input: text, encoding: 'utf8' },
  );
  if (error) throw error;
  if (status !== 0) throw new Error(`${path} cannot be formatted: ${stderr}`);
  return stdout;
}

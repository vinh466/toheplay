// How the hub and a game are built for the dev form (packet dev-form, V3): with Vite in this process and into memory, in
// a tenth of a second to half a one, or by the game's own `build` script when it is built with something else.
import { execFile } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { build } from 'vite';

/** The files of one build by their paths in its folder, such as `assets/index-1a2b.js`. */
export type Files = ReadonlyMap<string, Buffer>;

/** The lines of an error that help: what, in which file, at which line. */
const MOST_LINES = 16;

/** Without colours, without the trace through the tools, and with paths as one writes them in this repository. */
export function readable(text: string, root: string): string {
  const lines = text
    // biome-ignore lint/suspicious/noControlCharactersInRegex: the colours of a terminal begin with one.
    .replace(/\u001b\[[0-9;]*m/g, '')
    .replaceAll(`${root}${sep}`, '')
    .split('\n')
    .filter((line) => line.trim() !== '' && !/^\s+at /.test(line));
  return lines.slice(0, MOST_LINES).join('\n');
}

const messageOf = (error: unknown): string => (error instanceof Error ? error.message : String(error));

/** Not made small: a name in an error is then a name in the source, and it takes half the time. */
export async function buildWithVite(configFile: string, root: string): Promise<Files> {
  try {
    const made = await build({
      configFile,
      logLevel: 'silent',
      build: { write: false, minify: false, reportCompressedSize: false },
    });
    const files = new Map<string, Buffer>();
    for (const result of [made].flat()) {
      if (!('output' in result)) throw new Error(`${configFile} watches: a build has an end`);
      for (const file of result.output)
        files.set(file.fileName, Buffer.from(file.type === 'chunk' ? file.code : file.source));
    }
    return files;
  } catch (error) {
    throw new Error(readable(messageOf(error), root), { cause: error });
  }
}

/** Runs a command; its output is the error when it fails. */
export function run(
  command: string,
  args: readonly string[],
  { cwd, root, env = process.env }: { cwd: string; root: string; env?: NodeJS.ProcessEnv },
): Promise<string> {
  const options = { cwd, env, maxBuffer: 32 * 1024 * 1024, encoding: 'utf8' } as const;
  return new Promise((done, fail) => {
    execFile(command, args, options, (error, stdout, stderr) => {
      if (!error) return done(stdout);
      // The end says what went wrong; before it stands what went well.
      const said = readable(`${stdout}\n${stderr}`, root) || error.message;
      fail(new Error(said, { cause: error }));
    });
  });
}

/** Every file below a folder. */
export function readFiles(folder: string): Files {
  const files = new Map<string, Buffer>();
  for (const entry of readdirSync(folder, { recursive: true, withFileTypes: true })) {
    if (!entry.isFile()) continue;
    const path = join(entry.parentPath, entry.name);
    files.set(relative(folder, path).split(sep).join('/'), readFileSync(path));
  }
  return files;
}

/** The game's `build` script, whatever it runs, and then its `dist/`: all that the contract asks of a game. */
export async function buildWithScript(folder: string, root: string): Promise<Files> {
  await run(process.execPath, ['--run', 'build'], { cwd: folder, root });
  return readFiles(join(folder, 'dist'));
}

export function buildGame(folder: string, root: string): Promise<Files> {
  const configFile = join(folder, 'vite.config.ts');
  return existsSync(configFile) ? buildWithVite(configFile, root) : buildWithScript(folder, root);
}

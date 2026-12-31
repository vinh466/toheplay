// From a commit to images (packet uat-stack, U3): its files from git, never a working tree, and the release's three
// Dockerfiles. Used by scripts/uat.ts.
import { execFileSync, spawn } from 'node:child_process';
import { closeSync, mkdirSync, mkdtempSync, openSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { IMAGES } from './uat-plan.ts';

/** The files of `commit` in a folder of their own, gone when this process is. */
export function unpack(repository: string, commit: string): string {
  const folder = mkdtempSync(join(tmpdir(), 'toheplay-uat-'));
  process.once('exit', () => rmSync(folder, { recursive: true, force: true }));
  const sources = join(folder, 'sources');
  const tar = join(folder, 'sources.tar');
  mkdirSync(sources);
  execFileSync('git', ['archive', '--output', tar, commit], { cwd: repository });
  execFileSync('tar', ['-x', '-f', tar, '-C', sources]);
  rmSync(tar);
  return sources;
}

/** Builds one image; its log goes to a file, whose end is told when the build fails. */
function buildImage(name: string, image: string, sources: string, log: string, signal: AbortSignal): Promise<void> {
  const started = Date.now();
  const file = openSync(log, 'w');
  const args = ['build', '--progress', 'plain', '-f', `deploy/docker/${name}.Dockerfile`, '-t', image, '.'];
  const build = spawn('docker', args, { cwd: sources, stdio: ['ignore', file, file], signal });
  closeSync(file);
  return new Promise((done, fail) => {
    build.once('error', fail);
    build.once('exit', (code) => {
      if (code === 0) {
        console.log(`uat: built ${name} in ${Math.round((Date.now() - started) / 1000)} s`);
        return done();
      }
      const end = readFileSync(log, 'utf8').trimEnd().split('\n').slice(-25).join('\n');
      fail(new Error(`the image ${name} does not build:\n${end}\nAll of it: ${log}`));
    });
  });
}

/** The three images side by side: their first steps are the same, and Docker does them once. The first fault ends all. */
export async function buildImages(sources: string, project: string, commit: string, logs: string): Promise<void> {
  const rest = new AbortController();
  process.once('exit', () => rest.abort());
  try {
    await Promise.all(
      IMAGES.map((name) =>
        buildImage(name, `${project}-${name}:${commit}`, sources, join(logs, `build-${name}.log`), rest.signal),
      ),
    );
  } finally {
    rest.abort();
  }
}

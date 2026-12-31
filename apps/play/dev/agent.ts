// `pnpm agent <dev | uat> <step>…` (packet dev-form, V6): plays the app as an agent, many steps in one call. It only
// carries the steps to the process that holds the browser (player/serve.ts) and prints the answer, so a call costs next
// to nothing; the first one starts that process.
//
// `pnpm` itself takes a second or two for each call; `node --run agent -- dev see` is the same without it.
import { spawn } from 'node:child_process';
import { mkdirSync, openSync, readFileSync, rmSync } from 'node:fs';
import { request } from 'node:http';
import { join } from 'node:path';
import { DEV_FOLDER } from './place.ts';
import { socketFile } from './player/socket.ts';
import { readStep, USAGE } from './player/steps.ts';
import { isTarget, targetOf } from './player/target.ts';

/** How long the first call waits for the process to listen; the browser and the sign-in come after. */
const START_MS = 15_000;

function send(socket: string, steps: readonly string[]): Promise<{ status: number; text: string }> {
  return new Promise((done, fail) => {
    const asked = request({ socketPath: socket, method: 'POST' }, (answer) => {
      let text = '';
      answer.setEncoding('utf8').on('data', (piece: string) => {
        text += piece;
      });
      answer.on('end', () => done({ status: answer.statusCode ?? 0, text }));
      answer.on('error', fail);
    });
    asked.on('error', fail);
    asked.end(JSON.stringify(steps));
  });
}

const [target, ...steps] = process.argv.slice(2);
if (!isTarget(target) || steps.length === 0) {
  console.error(USAGE);
  process.exit(2);
}
try {
  steps.forEach(readStep);
  // Says that nothing runs, before a browser is started for it.
  await targetOf(target);
} catch (error) {
  console.error((error as Error).message);
  process.exit(2);
}

const socket = socketFile(target);
const log = join(DEV_FOLDER, `agent-${target}.log`);
const isAbsent = (error: NodeJS.ErrnoException) => error.code === 'ENOENT' || error.code === 'ECONNREFUSED';
let answer: Awaited<ReturnType<typeof send>> | undefined;
let child: ReturnType<typeof spawn> | undefined;
const end = Date.now() + START_MS;
while (!answer) {
  try {
    answer = await send(socket, steps);
  } catch (error) {
    if (!isAbsent(error as NodeJS.ErrnoException)) {
      console.error(`agent: it was cut off: ${(error as Error).message}\n${readFileSync(log, 'utf8')}`);
      process.exit(1);
    }
    if (!child) {
      if (steps.length === 1 && steps[0] === 'close') process.exit(0);
      // Whoever held it before was killed.
      rmSync(socket, { force: true });
      mkdirSync(DEV_FOLDER, { recursive: true });
      const out = openSync(log, 'w');
      const serve = join(import.meta.dirname, 'player/serve.ts');
      child = spawn(process.execPath, [serve, target], { detached: true, stdio: ['ignore', out, out] });
      child.unref();
    } else if (Date.now() > end) {
      console.error(`agent: the browser's process does not answer:\n${readFileSync(log, 'utf8')}`);
      process.exit(1);
    }
    await new Promise((wait) => setTimeout(wait, 50));
  }
}
process.stdout.write(answer.text);
process.exitCode = answer.status === 200 ? 0 : 1;

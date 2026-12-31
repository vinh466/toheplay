// Runs a program that must not outlive the one that started it, for whatever reason that one goes, a kill included
// (review round 2, L6): this small process stands between them and holds the starter's end of its own input, which
// closes with the starter. Used for the API by the tests' stack (stack.ts) and by the dev form (dev/api.ts).
const GUARD = `
import { spawn } from 'node:child_process';
const child = spawn(process.execPath, [process.argv[1]], { stdio: ['ignore', 'inherit', 'inherit'] });
const stop = () => { if (child.exitCode === null) child.kill('SIGTERM'); };
process.stdin.on('close', stop);
process.stdin.resume();
for (const signal of ['SIGTERM', 'SIGINT']) process.on(signal, stop);
child.on('exit', (code) => process.exit(code ?? 1));
`;

/** Node's arguments that run `file` so. The starter keeps its input open, as a pipe, for as long as it shall run. */
export const guarded = (file: string): string[] => ['--input-type=module', '-e', GUARD, file];

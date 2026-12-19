import { spawn } from 'node:child_process';
import { createWriteStream } from 'node:fs';

export interface Ran {
  readonly code: number | null;
  readonly stdout: string;
  readonly stderr: string;
  readonly timedOut: boolean;
  readonly durationMs: number;
}

// After the child exits, how long its grandchildren may keep the pipes open before they are cut.
const DRAIN_MS = 2000;

// Runs a command without a shell, with a deadline; stdout is also copied to `teePath` when given.
// The child leads its own process group, so a timeout ends everything it started (a check's pnpm → turbo → vitest),
// not only the child.
export function runProcess(
  command: string,
  args: readonly string[],
  options: { cwd: string; timeoutSeconds: number; teePath?: string; env?: NodeJS.ProcessEnv; stdin?: string },
): Promise<Ran> {
  const started = Date.now();
  return new Promise((resolve) => {
    const child = spawn(command, args, {
      cwd: options.cwd,
      env: options.env ?? process.env,
      stdio: [options.stdin === undefined ? 'ignore' : 'pipe', 'pipe', 'pipe'],
      detached: true,
    });
    const tee = options.teePath === undefined ? undefined : createWriteStream(options.teePath);
    let stdout = '';
    let stderr = '';
    let timedOut = false;
    let settled = false;
    const killGroup = (signal: NodeJS.Signals) => {
      try {
        if (child.pid !== undefined) process.kill(-child.pid, signal);
      } catch {
        // The group is already gone.
      }
    };
    const timer = setTimeout(() => {
      timedOut = true;
      killGroup('SIGTERM');
      setTimeout(() => killGroup('SIGKILL'), 5000).unref();
    }, options.timeoutSeconds * 1000);
    // Decode as UTF-8 in the stream, so a character split across two chunks stays whole (Vietnamese text).
    child.stdout?.setEncoding('utf8');
    child.stderr?.setEncoding('utf8');
    child.stdout?.on('data', (chunk: string) => {
      stdout += chunk;
      tee?.write(chunk);
    });
    child.stderr?.on('data', (chunk: string) => {
      stderr += chunk;
    });
    // A child that exits before reading its prompt must not crash the crew with EPIPE.
    child.stdin?.on('error', (error) => {
      stderr += `stdin: ${String(error)}\n`;
    });
    if (options.stdin !== undefined) child.stdin?.end(options.stdin);
    const finish = (code: number | null) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      tee?.end();
      resolve({ code, stdout, stderr, timedOut, durationMs: Date.now() - started });
    };
    child.on('error', (error) => {
      stderr += String(error);
      finish(null);
    });
    child.on('close', (code) => finish(code));
    // 'close' waits for every holder of the pipes; a grandchild left running would hold it open. Cut it after a drain.
    child.on('exit', (code) => {
      setTimeout(() => {
        if (settled) return;
        killGroup('SIGKILL');
        child.stdout?.destroy();
        child.stderr?.destroy();
        finish(code);
      }, DRAIN_MS);
    });
  });
}

// Runs a check line through bash (checks are shell commands written by the master in a brief).
export function runShell(line: string, cwd: string, timeoutSeconds: number): Promise<Ran> {
  return runProcess('bash', ['-o', 'pipefail', '-c', line], { cwd, timeoutSeconds });
}

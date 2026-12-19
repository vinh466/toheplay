// The Claude worker: headless Claude Code (`claude -p --output-format json`). `--tools` is the whole tool set (read
// tools, plus Edit and Write for a build); `--restricted` ignores user, project and local settings (their allow rules
// and hooks), removes every tool that runs code, and confines file tools to the working folder; `--strict-mcp-config`
// loads no MCP server; `dontAsk` refuses anything not allowed. Claude Code 2.1.353, `claude --help`.
import { writeFileSync } from 'node:fs';
import type { Kind } from '../brief.ts';
import { runProcess } from '../process.ts';
import type { Worker, WorkerRequest, WorkerResult } from './types.ts';

export const CLAUDE_DEFAULT_MODEL = 'sonnet';

const READ_TOOLS = ['Read', 'Grep', 'Glob'];
// Secrets a worker never reads; Read rules cover Grep and Glob too. The canary proves them.
export const SECRET_RULES = ['Read(**/.env)', 'Read(**/.env.*)', 'Read(**/*.pem)', 'Read(**/*.key)'];
export function claudeTools(kind: Kind): string[] {
  return kind === 'build' ? [...READ_TOOLS, 'Edit', 'Write'] : READ_TOOLS;
}

interface ClaudeJson {
  result?: string;
  is_error?: boolean;
  total_cost_usd?: number;
  num_turns?: number;
  usage?: { input_tokens?: number; output_tokens?: number; cache_read_input_tokens?: number };
}

export const claudeWorker: Worker = {
  name: 'claude',
  defaultModel: CLAUDE_DEFAULT_MODEL,
  async run(request: WorkerRequest): Promise<WorkerResult> {
    const model = request.model ?? CLAUDE_DEFAULT_MODEL;
    const ran = await runProcess(
      'claude',
      [
        '-p',
        '--output-format',
        'json',
        '--model',
        model,
        '--restricted',
        '--strict-mcp-config',
        '--disable-slash-commands',
        '--tools',
        claudeTools(request.kind).join(','),
        '--permission-mode',
        'dontAsk',
        '--allowedTools',
        claudeTools(request.kind).join(','),
        '--disallowedTools',
        ...SECRET_RULES,
        '--no-session-persistence',
      ],
      { cwd: request.cwd, timeoutSeconds: request.timeoutSeconds, stdin: request.prompt },
    );
    writeFileSync(request.eventsPath, ran.stdout);
    let parsed: ClaudeJson = {};
    try {
      parsed = JSON.parse(ran.stdout) as ClaudeJson;
    } catch {
      // Reported below as "no answer".
    }
    const text = (parsed.result ?? '').trim();
    const error = ran.timedOut
      ? `timed out after ${request.timeoutSeconds} s`
      : ran.code !== 0 || parsed.is_error === true
        ? `exit ${ran.code}: ${(text || ran.stderr).trim().slice(-500)}`
        : text === ''
          ? 'no answer'
          : undefined;
    return {
      ok: error === undefined,
      text,
      model,
      durationMs: ran.durationMs,
      tokens: {
        input: parsed.usage?.input_tokens ?? 0,
        output: parsed.usage?.output_tokens ?? 0,
        cacheRead: parsed.usage?.cache_read_input_tokens ?? 0,
      },
      costUsd: parsed.total_cost_usd ?? 0,
      // Claude's JSON gives turns, not tool calls.
      toolCalls: undefined,
      error,
    };
  },
};

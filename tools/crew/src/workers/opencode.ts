// The opencode worker: `opencode run --format json` with a crew agent from the repository's `.opencode/opencode.json`.
// Each agent is a tool whitelist: crew-scout and crew-review read; crew-build reads and edits. Denying `edit` alone is
// not enough: on 2026-12-19 a read-only agent edited a file through the `subagent` tool, and the `execute` tool
// reaches MCP tools (docs/guides/crew.md, "Safety"). `--auto` approves only what an agent does not deny.
// `--standalone` starts a private server, so OPENCODE_CONFIG reaches it and a run outside the repository (a scout
// with a `cwd`) still finds the crew agents; the background service would ignore it. OPENCODE_DISABLE_PROJECT_CONFIG
// keeps a config in the scout's folder from redefining the crew agents.
import { runProcess } from '../process.ts';
import type { Worker, WorkerRequest, WorkerResult } from './types.ts';

export const OPENCODE_DEFAULT_MODEL = 'opencode-go/deepseek-v4.1-flash';

interface Part {
  readonly type?: string;
  readonly text?: string;
  readonly tokens?: { input?: number; output?: number; cache?: { read?: number } };
  readonly cost?: number;
  readonly state?: { status?: string; error?: string };
}

// What a provider said of a failure, in its own words, and what the master does about the one that is theirs to mend.
function saidBy(error: unknown): string {
  const { type, message, status } = (error ?? {}) as { type?: string; message?: string; status?: number };
  if (typeof message !== 'string') return JSON.stringify(error).slice(0, 500);
  const hint = type === 'provider.auth' ? '; `opencode auth login` signs in again' : '';
  return `${message}${status === undefined ? '' : ` (${status})`}${hint}`.slice(0, 500);
}

// Reads opencode's JSON lines: text parts make the answer; step-finish parts carry tokens and cost.
export function parseOpencodeEvents(stdout: string): Omit<WorkerResult, 'ok' | 'model' | 'durationMs' | 'error'> & {
  errors: string[];
} {
  const texts: string[] = [];
  const errors: string[] = [];
  let input = 0;
  let output = 0;
  let cacheRead = 0;
  let costUsd = 0;
  let toolCalls = 0;
  for (const line of stdout.split('\n')) {
    if (line.trim() === '') continue;
    let event: { type?: string; part?: Part; error?: unknown };
    try {
      event = JSON.parse(line) as typeof event;
    } catch {
      continue;
    }
    const part = event.part;
    if (event.type === 'error') errors.push(saidBy(event.error ?? event));
    if (part === undefined) continue;
    if (part.type === 'text' && typeof part.text === 'string') texts.push(part.text);
    if (part.type === 'tool') {
      toolCalls += 1;
      if (part.state?.status === 'error' && part.state.error !== undefined) errors.push(part.state.error.slice(0, 300));
    }
    if (part.type === 'step-finish') {
      input += part.tokens?.input ?? 0;
      output += part.tokens?.output ?? 0;
      cacheRead += part.tokens?.cache?.read ?? 0;
      costUsd += part.cost ?? 0;
    }
  }
  return { text: texts.join('\n\n').trim(), tokens: { input, output, cacheRead }, costUsd, toolCalls, errors };
}

export const opencodeWorker: Worker = {
  name: 'opencode',
  defaultModel: OPENCODE_DEFAULT_MODEL,
  async run(request: WorkerRequest): Promise<WorkerResult> {
    const model = request.model ?? OPENCODE_DEFAULT_MODEL;
    const ran = await runProcess(
      'opencode',
      [
        'run',
        '--standalone',
        '--archived',
        '--auto',
        '--format',
        'json',
        '--agent',
        `crew-${request.kind}`,
        '--model',
        model,
        '--title',
        `crew ${request.runId}`,
        request.prompt,
      ],
      {
        cwd: request.cwd,
        timeoutSeconds: request.timeoutSeconds,
        teePath: request.eventsPath,
        env: { ...process.env, OPENCODE_CONFIG: request.configPath, OPENCODE_DISABLE_PROJECT_CONFIG: '1' },
      },
    );
    const parsed = parseOpencodeEvents(ran.stdout);
    const error = ran.timedOut
      ? `timed out after ${request.timeoutSeconds} s`
      : ran.code !== 0
        ? `exit ${ran.code}: ${[...parsed.errors, ran.stderr.trim().slice(-500)].filter(Boolean).join('; ') || 'it did not say why'}`
        : parsed.text === ''
          ? `no answer${parsed.errors.length > 0 ? `: ${parsed.errors.join('; ')}` : ''}`
          : undefined;
    return {
      ok: error === undefined,
      text: parsed.text,
      model,
      durationMs: ran.durationMs,
      tokens: parsed.tokens,
      costUsd: parsed.costUsd,
      toolCalls: parsed.toolCalls,
      error,
    };
  },
};

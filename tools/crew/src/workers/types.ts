import type { Kind } from '../brief.ts';

export interface WorkerRequest {
  readonly runId: string;
  readonly kind: Kind;
  readonly model: string | undefined;
  readonly cwd: string;
  readonly prompt: string;
  readonly timeoutSeconds: number;
  // Where the worker's raw event stream is written, for the master to read when the report is not enough.
  readonly eventsPath: string;
  // The repository's opencode config with the crew agents (.opencode/opencode.json).
  readonly configPath: string;
}

export interface WorkerResult {
  readonly ok: boolean;
  // The worker's final answer, the report included.
  readonly text: string;
  readonly model: string;
  readonly durationMs: number;
  readonly tokens: { readonly input: number; readonly output: number; readonly cacheRead: number };
  // What the worker's provider reported; 0 on a flat-rate plan.
  readonly costUsd: number;
  // Undefined when the worker does not report it.
  readonly toolCalls: number | undefined;
  readonly error: string | undefined;
}

export interface Worker {
  readonly name: string;
  readonly defaultModel: string;
  run(request: WorkerRequest): Promise<WorkerResult>;
}

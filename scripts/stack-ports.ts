// The host ports of the local stack, and what `pnpm stack:up` says when another program holds one (packet local-loop,
// L6). Kept apart from scripts/stack.ts, which runs a command when it is loaded. Tests: scripts/stack-ports.test.ts.
import { createServer } from 'node:net';

export interface StackPort {
  /** The Compose service that takes it. */
  readonly service: string;
  readonly variable: string;
  readonly port: number;
  /** The other line of `.env` that names the port, on another one; `undefined` when the owner's names another place. */
  readonly follows: (port: number) => string | undefined;
}

/** The ports `up` needs, with the defaults of deploy/compose/compose.yaml and .env.example. */
export function stackPorts(env: NodeJS.ProcessEnv): StackPort[] {
  const on = (value: string, port: number) => {
    const url = new URL(value);
    url.port = String(port);
    // A URL adds a slash to an origin; the API wants the exact Origin header.
    return url.pathname === '/' && !value.endsWith('/') ? url.href.slice(0, -1) : url.href;
  };
  const line = (variable: string, fallback: string, current: number) => (port: number) => {
    const value = env[variable] || fallback;
    return new URL(value).port === String(current) ? `${variable}=${on(value, port)}` : undefined;
  };
  const postgres = Number(env.TOHE_PG_PORT || 55432);
  const idp = Number(env.TOHE_IDP_PORT || 7500);
  const https = Number(env.TOHE_HTTPS_PORT || 8443);
  return [
    {
      service: 'postgres',
      variable: 'TOHE_PG_PORT',
      port: postgres,
      follows: line('DATABASE_URL', 'postgres://toheplay:toheplay@127.0.0.1:55432/toheplay', postgres),
    },
    {
      service: 'idp',
      variable: 'TOHE_IDP_PORT',
      port: idp,
      follows: line('TOHE_OIDC_ISSUER', 'http://localhost:7500/tohe', idp),
    },
    {
      service: 'caddy',
      variable: 'TOHE_HTTPS_PORT',
      port: https,
      follows: line('TOHE_PLAYERS_ORIGIN', 'https://toheplay.localhost:8443', https),
    },
  ];
}

/** What to say about a busy port: who holds it and the lines of `.env` that move the stack to `free`. */
export function busyPortMessage(port: StackPort, holder: string | undefined, free: number): string {
  const follows = port.follows(free);
  return [
    `stack: 127.0.0.1:${port.port} (${port.service}) is taken by ${holder ? `the container ${holder}` : 'another program'}.`,
    'Leave it alone and move this stack: put this in .env (a copy of .env.example), then run it again:',
    `  ${port.variable}=${free}`,
    ...(follows ? [`  ${follows}`] : []),
  ].join('\n');
}

/** Whether something listens on 127.0.0.1:`port`. */
export function isBusy(port: number): Promise<boolean> {
  return new Promise((done) => {
    const probe = createServer();
    probe.once('error', (error: NodeJS.ErrnoException) => done(error.code === 'EADDRINUSE'));
    probe.listen(port, '127.0.0.1', () => probe.close(() => done(false)));
  });
}

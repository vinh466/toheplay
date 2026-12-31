// The port of a worktree's form (packet dev-form, V2). It is taken first and says whose it is from then on; the pages
// behind it come when they stand.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer, type RequestListener, type Server } from 'node:http';
import { dirname } from 'node:path';
import { WHO } from './note.ts';
import { FIRST_PORT, PORT_FILE } from './place.ts';

export interface Port {
  readonly server: Server;
  readonly port: number;
  /** From now on this answers all but who is here. */
  open(door: RequestListener): void;
  /** The next form of this worktree takes it again, so that a page that is still open finds it. */
  keep(): void;
}

/** Listening is what takes a port: two forms that start at once never get the same. */
function listen(server: Server, port: number): Promise<boolean> {
  return new Promise((done, fail) => {
    const failed = (error: NodeJS.ErrnoException) => (error.code === 'EADDRINUSE' ? done(false) : fail(error));
    server.once('error', failed);
    server.listen(port, '127.0.0.1', () => {
      server.off('error', failed);
      done(true);
    });
  });
}

/** The last port of this worktree, else the first free one. */
export async function takePort(): Promise<Port> {
  let last = Number.NaN;
  try {
    last = Number(readFileSync(PORT_FILE, 'utf8'));
  } catch {
    // The first run in this worktree.
  }
  let door: RequestListener = (_, response) => response.writeHead(503).end('it is still starting\n');
  const server = createServer((request, response) => {
    if (request.url === WHO) response.end(`${process.pid}\n`);
    else door(request, response);
  });
  for (const port of [last, ...Array.from({ length: 100 }, (_, i) => FIRST_PORT + i)]) {
    if (!Number.isInteger(port) || !(await listen(server, port))) continue;
    return {
      ...{ server, port },
      open: (next) => {
        door = next;
      },
      keep: () => {
        mkdirSync(dirname(PORT_FILE), { recursive: true });
        writeFileSync(PORT_FILE, `${port}\n`);
      },
    };
  }
  throw new Error(`dev: no free port from ${FIRST_PORT} on`);
}

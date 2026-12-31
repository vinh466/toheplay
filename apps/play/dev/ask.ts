// One request to a server on this machine, by the name a browser knows it by. Not every resolver knows the names under
// `.localhost`, as every browser does, so this one goes to 127.0.0.1 and names the host beside.
import { request } from 'node:http';

export interface Answer {
  readonly status: number;
  readonly body: string;
  readonly location: string | undefined;
  /** The `Set-Cookie` headers as they came. */
  readonly cookies: readonly string[];
}

export interface Asking {
  /** Sent as JSON, by POST; without this or `form` it is a GET. */
  readonly json?: unknown;
  /** Sent as a page's form. */
  readonly form?: Readonly<Record<string, string>>;
  readonly cookie?: string;
  /** Milliseconds without a word after which it fails with `ETIMEDOUT`; without it, it waits. */
  readonly patience?: number;
}

export function ask(url: string, { json, form, cookie, patience }: Asking = {}): Promise<Answer> {
  const { host, port, pathname, search, origin } = new URL(url);
  const body = json === undefined ? form && new URLSearchParams(form).toString() : JSON.stringify(json);
  const type = form ? 'application/x-www-form-urlencoded' : 'application/json';
  return new Promise((done, fail) => {
    const asked = request(
      {
        ...{ host: '127.0.0.1', port: port || 80, path: `${pathname}${search}`, method: body ? 'POST' : 'GET' },
        headers: {
          host,
          // The API takes a change only from its own page (identity §5.3).
          ...(body && { origin, 'content-type': type, 'content-length': Buffer.byteLength(body) }),
          ...(cookie && { cookie }),
        },
      },
      (answer) => {
        let text = '';
        answer.setEncoding('utf8');
        answer.on('data', (piece: string) => {
          text += piece;
        });
        answer.on('error', fail);
        answer.on('end', () =>
          done({
            status: answer.statusCode ?? 0,
            body: text,
            location: answer.headers.location,
            cookies: answer.headers['set-cookie'] ?? [],
          }),
        );
      },
    );
    asked.on('error', fail);
    if (patience !== undefined)
      asked.setTimeout(patience, () => asked.destroy(Object.assign(new Error('no answer'), { code: 'ETIMEDOUT' })));
    asked.end(body);
  });
}

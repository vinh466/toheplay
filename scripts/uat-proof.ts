// The proof that uat stands (packet uat-stack, U8): what a player's browser asks for first, through the door it uses.
// Playing is not proved here; `pnpm agent uat` plays. Tests: scripts/uat-proof.test.ts.
import { request } from 'node:http';
import { gameHost, gameOrigins } from './games.ts';
import { issuer, LOCAL, type Place, playersOrigin, type Release } from './uat-plan.ts';

export interface Answer {
  readonly status: number;
  readonly headers: Readonly<Record<string, string | string[] | undefined>>;
  readonly body: string;
}

export interface Page {
  readonly name: string;
  /** As the browser sends it, with the port where there is one. */
  readonly host: string;
  readonly path: string;
  /** What is wrong with an answer; nothing when it is right. */
  readonly wrong: (answer: Answer) => string | undefined;
}

const notOk = ({ status }: Answer) => (status === 200 ? undefined : `answers ${status}`);

export function pagesOf(release: Release, port: number, place: Place = LOCAL): Page[] {
  const { host } = place;
  // What the browser names: behind the gateway there is no port.
  const as = (name: string) => (place.isPublic ? name : `${name}:${port}`);
  const origin = playersOrigin(port, place);
  const frames = `frame-src ${gameOrigins(release.games, origin)};`;
  const released: Page[] = [
    { name: 'the API', host: as(host), path: '/api/health/ready', wrong: notOk },
    {
      name: 'the hub',
      host: as(host),
      path: '/play/',
      wrong: (answer) =>
        notOk(answer) ??
        (String(answer.headers['content-security-policy']).includes(frames) ? undefined : 'does not frame every game'),
    },
    ...release.games.map((game) => ({
      name: `the page of ${game.id}`,
      host: as(gameHost(game.id, host)),
      path: `/${game.version}/${game.entry}`,
      wrong: (answer: Answer) =>
        notOk(answer) ??
        Object.entries(release.gameHeaders)
          .filter(([name, value]) => answer.headers[name.toLowerCase()] !== value)
          .map(([name]) => `has a wrong ${name}: ${answer.headers[name.toLowerCase()]}`)[0],
    })),
  ];
  // Google is not ours to prove, and nothing leads from localhost to the public one.
  if (place.isPublic) return released;
  return [
    ...released,
    {
      name: 'the sign-in provider',
      host: as(`idp.${host}`),
      path: `${new URL(issuer(port)).pathname}/.well-known/openid-configuration`,
      // It names itself after the address it was asked on, and the API takes no other name.
      wrong: (answer) =>
        notOk(answer) ??
        ((JSON.parse(answer.body) as { issuer?: string }).issuer === issuer(port) ? undefined : 'has another name'),
    },
    {
      name: 'http://localhost',
      host: as('localhost'),
      path: '/',
      wrong: ({ headers }) => (headers.location === `${origin}/` ? undefined : 'does not lead to uat'),
    },
  ];
}

/** Asks the door at `address` for a page of `host`: Node need not know names under .localhost. */
function ask(address: string, port: number, { host, path }: Page): Promise<Answer> {
  return new Promise((done, fail) => {
    const asking = request({ host: address, port, path, headers: { host }, timeout: 5000 });
    asking.on('response', (response) => {
      let body = '';
      response.setEncoding('utf8');
      response.on('data', (chunk: string) => {
        body += chunk;
      });
      response.on('end', () => done({ status: response.statusCode ?? 0, headers: response.headers, body }));
      response.on('error', fail);
    });
    asking.on('timeout', () => asking.destroy(new Error('no answer in 5 s')));
    asking.on('error', fail);
    asking.end();
  });
}

/** What is still wrong after `seconds`; nothing when every page is right. The provider needs some to start. */
export async function prove(
  port: number,
  pages: readonly Page[],
  seconds: number,
  address = '127.0.0.1',
): Promise<string[]> {
  const until = Date.now() + seconds * 1000;
  const found = await Promise.all(
    pages.map(async (page) => {
      for (;;) {
        const wrong = await ask(address, port, page)
          .then(page.wrong)
          .catch((error: Error) => error.message);
        if (wrong === undefined) return undefined;
        if (Date.now() > until) return `${page.name} ${wrong}`;
        await new Promise((wait) => setTimeout(wait, 250));
      }
    }),
  );
  return found.filter((problem) => problem !== undefined);
}

// Signs a player in as a browser would, over HTTP and through the mock provider's own form (identity §4.1; ADR-0012 §8):
// for the person who opens the dev form's link and for the agent's browser, on `dev` and on `uat` alike. The last step
// is the hub's: it finishes the sign-in on `/play/auth` and writes what it keeps on the device itself.
import { ask } from './ask.ts';

export interface Account {
  /** The account at the provider: any name is its own account there. */
  readonly subject: string;
  /** The player's name when the account is new. */
  readonly username: string;
}

/** Where the browser goes to finish the sign-in, and the cookies it needs for it. */
export interface Begun {
  readonly path: string;
  readonly cookies: readonly string[];
}

const pairOf = (cookie: string): string => cookie.split(';')[0] as string;

async function begin(play: string, subject: string): Promise<{ query: string; cookies: readonly string[] }> {
  const started = await ask(`${play}/api/identity/sign-in/start`, { json: {} });
  if (started.status !== 200) throw new Error(`the sign-in does not start: ${started.status} ${started.body}`);
  const { url } = JSON.parse(started.body) as { url: string };
  // What the person does there: types the account's name and sends the form.
  const sent = await fetch(url, {
    method: 'POST',
    body: new URLSearchParams({ username: subject, claims: '' }),
    redirect: 'manual',
  });
  const back = sent.headers.get('location');
  if (sent.status !== 302 || !back) throw new Error(`the sign-in provider answers ${sent.status} without a way back`);
  return { query: new URL(back).search.slice(1), cookies: started.cookies };
}

/** Makes the account's player unless it has one. `invite` is asked for a code only then. */
export async function ensurePlayer(play: string, account: Account, invite: () => Promise<string>): Promise<void> {
  const finish = async (more: object) => {
    const { query, cookies } = await begin(play, account.subject);
    const cookie = cookies.map(pairOf).join('; ');
    return ask(`${play}/api/identity/sign-in/finish`, { json: { query, ...more }, cookie });
  };
  const known = await finish({});
  if (known.status === 200) return;
  if (!known.body.includes('no_profile')) throw new Error(`the sign-in fails: ${known.status} ${known.body}`);
  const made = await finish({ invite: { code: await invite(), username: account.username } });
  if (made.status !== 201) throw new Error(`no player "${account.username}": ${made.status} ${made.body}`);
}

/** The sign-in of an account that has a player, up to where the hub takes over. */
export async function beginSignIn(play: string, subject: string): Promise<Begun> {
  const { query, cookies } = await begin(play, subject);
  return { path: `/play/auth?${query}`, cookies };
}

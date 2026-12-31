// Where an agent plays (packet dev-form, V6 and V8): `dev`, the form of this worktree, or `uat`, the one the owner plays
// on. On both it has a player of its own.
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { ask } from '../ask.ts';
import { whoRuns } from '../note.ts';
import type { Standing } from '../part.ts';
import { ownName, repoRoot } from '../place.ts';
import type { Account } from '../sign-in.ts';

export const TARGETS = ['dev', 'uat'] as const;
export type TargetName = (typeof TARGETS)[number];
export const isTarget = (name: string | undefined): name is TargetName => TARGETS.includes(name as TargetName);

export interface Target {
  readonly name: TargetName;
  /** The players' origin. */
  readonly play: string;
  readonly account: Account;
  /** A code for the first sign-in of the account. */
  invite(): Promise<string>;
  /** What a page at this path is made of now; nothing where nothing is built. `isAgain`: also tries what failed. */
  standing(path: string, isAgain?: boolean): Promise<Standing[]>;
}

/** Four groups of five of Crockford's letters, with dashes or without, wherever they stand in what a command says. */
export function inviteIn(text: string): string | undefined {
  return /\b[0-9A-HJKMNP-TV-Z]{5}(-?)(?:[0-9A-HJKMNP-TV-Z]{5}\1){2}[0-9A-HJKMNP-TV-Z]{5}\b/.exec(text)?.[0];
}

/** Each worktree plays on `uat` as somebody else, so two agents never write over each other's saves. */
function uatAccount(): Account {
  const short = createHash('sha256').update(repoRoot).digest('hex').slice(0, 8);
  return { subject: `agent-${ownName()}-${short}`, username: `may.${short}` };
}

/**
 * The one place that knows how an invite to `uat` is come by: its own command, which shows a code to a terminal only.
 * `script` is that terminal, and writes it nowhere.
 */
async function uatInvite(): Promise<string> {
  const command = process.env.TOHE_UAT_INVITE ?? 'node scripts/uat.ts invite --label agent';
  const { stdout, stderr, status, error } = spawnSync('script', ['-qec', command, '/dev/null'], {
    cwd: repoRoot,
    encoding: 'utf8',
  });
  const code = inviteIn(stdout);
  if (!code) throw new Error(`"${command}" gave no invite (exit ${status}): ${error?.message ?? `${stdout}${stderr}`}`);
  return code;
}

export async function targetOf(name: TargetName): Promise<Target> {
  if (name === 'uat') {
    const play = process.env.TOHE_UAT_ORIGIN ?? 'http://uat.toheplay.localhost:7600';
    return { name, play, account: uatAccount(), invite: uatInvite, standing: async () => [] };
  }
  const running = await whoRuns();
  if (!running) throw new Error('nothing runs in this worktree; start it first, and leave it running: pnpm dev');
  const { play } = running;
  if (play === undefined) throw new Error('"pnpm dev" is still starting; ask again once it says that it is ready');
  return {
    ...{ name, play, account: { subject: 'dev-agent', username: 'maychoi' } },
    invite: async () => (await ask(`${play}/__dev/invite`, { json: {} })).body.trim(),
    standing: async (path, isAgain = false) => {
      const { body } = await ask(`${play}/__dev/state?at=${encodeURIComponent(path)}${isAgain ? '&again' : ''}`);
      return JSON.parse(body) as Standing[];
    },
  };
}

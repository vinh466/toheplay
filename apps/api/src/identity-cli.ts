// The owner's commands (identity spec §4.6; packet K8b, B4): `pnpm --filter @toheplay/api identity <command>` in dev,
// `kubectl exec -it` into the API pod in prod, never as a Job: a Job's output reaches the cluster's log pipeline, and a
// code must not. The logic is the identity module's (createOwnerCommands); this file parses arguments and prints.
//
//   invite create [--label <text>] [--uses <n>]   make an invite code; prints its id, link and expiry, once. It lets in
//                                     one new person, or up to n
//   invite list                       the invites not yet used up, revoked or expired
//   invite revoke <id>                revoke a live invite
//   invite allow <username>           let that player make invites in the hub; `invite deny <username>` takes it back
//   signout <username>                delete every device holding the profile; the person signs in again
//   limits reset                      empty the redemption buckets (redeem:%)
//
// A command that makes a code prints it only when stdout is a terminal; otherwise it exits 1 before it connects, and
// makes no code. Reads DATABASE_URL, TOHE_IDENTITY_CODE_KEY and TOHE_PLAYERS_ORIGIN only. Exits 0 or 1.
import { createOwnerCommands, OwnerCommandError, type OwnerCommands } from './modules/identity/index.ts';
import { ConfigError, loadOwnerCliConfig, type OwnerCliConfig } from './platform/config.ts';
import { createDb, type DbPoolSettings } from './platform/db.ts';
import { createLogger } from './platform/logger.ts';

// One connection `[A]`: the commands run one statement or transaction at a time.
const OWNER_CLI_DB_POOL: DbPoolSettings = { max: 1, idleTimeoutMillis: 10_000, statementTimeoutMillis: 10_000 };

const USAGE = `usage: identity <command>
  invite create [--label <text>] [--uses <n>]
  invite list
  invite revoke <id>
  invite allow <username>
  invite deny <username>
  signout <username>
  limits reset`;

type Command =
  | { readonly name: 'invite create'; readonly label: string | undefined; readonly uses: number | undefined }
  | { readonly name: 'invite list' }
  | { readonly name: 'invite revoke'; readonly id: string }
  | { readonly name: 'invite allow' | 'invite deny'; readonly username: string }
  | { readonly name: 'signout'; readonly username: string }
  | { readonly name: 'limits reset' };

// The commands that print a code.
const MAKES_A_CODE: ReadonlySet<Command['name']> = new Set(['invite create']);

function parse(args: readonly string[]): Command | undefined {
  const [first, second, ...rest] = args;
  if (first === 'invite' && second === 'create') {
    const given: { label?: string; uses?: number } = {};
    for (let i = 0; i < rest.length; i += 2) {
      const [option, value] = [rest[i], rest[i + 1]];
      if (value === undefined) return undefined;
      if (option === '--label' && given.label === undefined) given.label = value;
      else if (option === '--uses' && given.uses === undefined) given.uses = Number(value);
      else return undefined;
    }
    return { name: 'invite create', label: given.label, uses: given.uses };
  }
  if (first === 'invite' && second === 'list' && rest.length === 0) return { name: 'invite list' };
  if (first === 'invite' && second === 'revoke' && rest.length === 1 && rest[0] !== undefined) {
    return { name: 'invite revoke', id: rest[0] };
  }
  if (first === 'invite' && (second === 'allow' || second === 'deny') && rest.length === 1 && rest[0] !== undefined) {
    return { name: `invite ${second}`, username: rest[0] };
  }
  if (first === 'signout' && second !== undefined && rest.length === 0) {
    return { name: 'signout', username: second };
  }
  if (first === 'limits' && second === 'reset' && rest.length === 0) return { name: 'limits reset' };
  return undefined;
}

function link(config: OwnerCliConfig, code: string): string {
  return `${config.playersOrigin}/play/join#invite=${code}`;
}

async function run(command: Command, commands: OwnerCommands, config: OwnerCliConfig): Promise<number> {
  const print = (line: string) => process.stdout.write(`${line}\n`);
  switch (command.name) {
    case 'invite create': {
      const invite = await commands.createInvite({ label: command.label, uses: command.uses });
      print(`invite ${invite.id}`);
      print(`link    ${link(config, invite.code)}`);
      print(`code    ${invite.code}`);
      print(`expires ${invite.expiresAt.toISOString()}`);
      print(`lets in ${invite.uses} new ${invite.uses === 1 ? 'person' : 'people'}`);
      return 0;
    }
    case 'invite list': {
      const invites = await commands.listInvites();
      if (invites.length === 0) print('no live invites');
      for (const invite of invites) {
        const label = invite.label === null ? '' : `  ${JSON.stringify(invite.label)}`;
        print(
          `${invite.id}  created ${invite.createdAt.toISOString()}  expires ${invite.expiresAt.toISOString()}  used ${invite.uses}/${invite.maxUses}${label}`,
        );
      }
      return 0;
    }
    case 'invite revoke': {
      const revoked = await commands.revokeInvite(command.id);
      print(revoked ? `revoked ${command.id}` : `no live invite ${command.id}`);
      return revoked ? 0 : 1;
    }
    case 'invite allow':
    case 'invite deny': {
      const may = command.name === 'invite allow';
      if (!(await commands.setCanInvite(command.username, may))) {
        print('no profile has that username');
        return 1;
      }
      print(may ? `${command.username} may invite` : `${command.username} may not invite`);
      return 0;
    }
    case 'signout': {
      const signedOut = await commands.signout(command.username);
      if (signedOut === undefined) {
        print('no profile has that username');
        return 1;
      }
      print(`profile ${signedOut.profileId}: ${signedOut.devices} devices signed out`);
      return 0;
    }
    case 'limits reset': {
      const deleted = await commands.resetLimits();
      print(`redemption limits reset (${deleted} rows)`);
      return 0;
    }
  }
}

async function main(args: readonly string[]): Promise<number> {
  const command = parse(args);
  if (command === undefined) {
    console.error(USAGE);
    return 1;
  }
  if (MAKES_A_CODE.has(command.name) && process.stdout.isTTY !== true) {
    console.error(
      `identity: "${command.name}" prints a code, so it runs only with a terminal on stdout ` +
        '(kubectl exec -it, never a Job or a pipe). No code was made.',
    );
    return 1;
  }
  let config: OwnerCliConfig;
  try {
    config = loadOwnerCliConfig();
  } catch (error) {
    if (!(error instanceof ConfigError)) throw error;
    console.error(`identity: ${error.message}`);
    return 1;
  }
  const logger = createLogger('info');
  const db = createDb(config.databaseUrl, logger, OWNER_CLI_DB_POOL);
  try {
    return await run(command, createOwnerCommands({ db, logger, codeKey: config.identityCodeKey }), config);
  } catch (error) {
    if (error instanceof OwnerCommandError) {
      console.error(`identity: ${error.message}`);
      return 1;
    }
    logger.error({ err: error, command: command.name }, 'identity: command failed');
    return 1;
  } finally {
    await db.destroy();
  }
}

process.exitCode = await main(process.argv.slice(2));

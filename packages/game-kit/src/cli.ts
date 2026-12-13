// conformance [--tap <id>=<selector>]... <dist-dir>... [-- <playwright args>]
//
// Checks each built game folder against the Game Contract in Chromium and WebKit, and runs the browser checks once.
// `--tap hello=#tap` names the element the kit taps to make the game `hello` save. Exit code: Playwright's.
// Packet K10; see docs/guides/development.md, "Conformance".
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { manifestSchema } from '@toheplay/contract';
import { GAMES_ENV, type GameUnderTest, kitRoot } from '../conformance/kit.ts';

function fail(message: string): never {
  console.error(`conformance: ${message}`);
  process.exit(2);
}

const args = process.argv.slice(2);
const split = args.indexOf('--');
const own = split < 0 ? args : args.slice(0, split);
const passThrough = split < 0 ? [] : args.slice(split + 1);

const taps = new Map<string, string>();
const dirs: string[] = [];
for (let i = 0; i < own.length; i++) {
  const arg = own[i] as string;
  if (arg === '--tap') {
    const value = own[++i] ?? '';
    const at = value.indexOf('=');
    if (at < 1 || at === value.length - 1) fail(`--tap takes <game id>=<css selector>, got "${value}"`);
    taps.set(value.slice(0, at), value.slice(at + 1));
  } else if (arg.startsWith('-')) {
    fail(`unknown option ${arg}`);
  } else {
    dirs.push(resolve(arg));
  }
}
if (dirs.length === 0) fail('name at least one built game folder (dist/)');

const used = new Set<string>();
const games = dirs.map((dist): GameUnderTest => {
  const file = resolve(dist, 'game.json');
  if (!existsSync(file)) fail(`${dist} holds no game.json; build the game first`);
  const parsed = manifestSchema.safeParse(JSON.parse(readFileSync(file, 'utf8')));
  if (!parsed.success) fail(`${file} does not parse: ${parsed.error.message}`);
  const tap = taps.get(parsed.data.id);
  used.add(parsed.data.id);
  return tap === undefined ? { dist } : { dist, tap };
});
const unused = [...taps.keys()].filter((id) => !used.has(id));
if (unused.length > 0) fail(`--tap names no game being checked: ${unused.join(', ')}`);

const cli = createRequire(import.meta.url).resolve('@playwright/test/cli');
const result = spawnSync(
  process.execPath,
  [cli, 'test', '--config', resolve(kitRoot, 'playwright.config.ts'), ...passThrough],
  { stdio: 'inherit', env: { ...process.env, [GAMES_ENV]: JSON.stringify(games) } },
);
if (result.error) fail(result.error.message);
process.exit(result.status ?? 1);

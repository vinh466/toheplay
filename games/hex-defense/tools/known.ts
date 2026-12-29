// Writes down the games the rules are known by, after a change that is meant: node tools/known.ts. It refuses while the
// version of the rules is the old one, because then old saves would go on in a different game.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { type Known, playKnown } from '../test/known.ts';

const file = new URL('../test/known.json', import.meta.url);
const now = playKnown();
const old = existsSync(file) ? (JSON.parse(readFileSync(file, 'utf8')) as Known) : undefined;
const changed = Object.keys(now.games).filter(
  (name) => old && name in old.games && old.games[name] !== now.games[name],
);
if (old?.rules === now.rules && changed.length > 0) {
  console.error(`These games changed: ${changed.join('; ')}. Raise RULES in rules/level.ts first.`);
  process.exitCode = 1;
} else {
  writeFileSync(file, `${JSON.stringify(now, null, 2)}\n`);
  console.log(`${Object.keys(now.games).length} games, rules ${now.rules}`);
}

// Writes down the games the rules are known by, after a change that is meant: node tools/known.ts. It refuses when a game
// changed, its level did not and the version of the rules is the old one: old saves would go on in a different game.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { changedByRules, type Known, playKnown } from '../test/known.ts';

const file = new URL('../test/known.json', import.meta.url);
const now = playKnown();
const old = existsSync(file) ? (JSON.parse(readFileSync(file, 'utf8')) as Known) : undefined;
const changed = old?.rules === now.rules ? changedByRules(old, now) : [];
if (changed.length > 0) {
  console.error(`These games changed: ${changed.join('; ')}. Raise RULES in rules/level.ts first.`);
  process.exitCode = 1;
} else {
  writeFileSync(file, `${JSON.stringify(now, null, 2)}\n`);
  console.log(`${Object.keys(now.levels).length} levels, rules ${now.rules}`);
}

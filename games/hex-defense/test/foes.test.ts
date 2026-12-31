// What the game says of an enemy is what its page says (docs/product/games/hex-defense.md, "Enemies"), though it is read
// off the numbers of the rules. Where the two part, somebody changed one of them: then this must be looked at, not bent.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { natureOf, worstOf } from '../client/hud/foes.ts';
import { ENEMIES, type EnemyKind, TOWERS, type TowerKind } from '../content/units.ts';

const page = readFileSync(new URL('../../../docs/product/games/hex-defense.md', import.meta.url), 'utf8');
/** The page's names of the towers there are; poison is still to come. A lamp stops nobody by itself. */
const NAMES: Readonly<Record<string, TowerKind>> = { bows: 'arrow', cannons: 'cannon', frost: 'frost' };
const rows = [...page.matchAll(/^\| (\w+) \| ([^|]+) \| ([^|]+) \| MVP \|$/gm)].map(
  ([, name = '', does = '', asks = '']) => ({
    kind: name.toLowerCase() as EnemyKind,
    does,
    asks,
  }),
);

describe('what stops an enemy', () => {
  it('is what the page says of each', () => {
    const seen = rows.filter(({ kind }) => Object.hasOwn(ENEMIES, kind));
    expect(seen.map(({ kind }) => kind).sort(), 'every enemy is on the page').toEqual(Object.keys(ENEMIES).sort());
    for (const { kind, asks } of seen) {
      const named = Object.entries(NAMES).flatMap(([name, tower]) => (asks.includes(name) ? [tower] : []));
      const { stops, isPair } = natureOf(kind);
      expect({ kind, stops: [...stops].sort(), isPair }).toEqual({
        ...{ kind, stops: named.sort(), isPair: asks.includes(' with ') },
      });
      if (named.length === 0) expect(asks).toContain('any tower');
    }
  });

  it('and so is what it is good at', () => {
    const lineOf = (kind: EnemyKind) => rows.find((row) => row.kind === kind)?.does ?? '';
    expect(natureOf('walker').trait).toBe('plain');
    expect(lineOf('walker')).toContain('Nothing special');
    expect(natureOf('runner').trait).toBe('fastAndFree');
    expect(lineOf('runner')).toMatch(/Fast.*frost cannot hold it/);
    expect(natureOf('brute')).toMatchObject({ trait: 'large', harm: 3 });
    expect(lineOf('brute')).toContain('costs 3 lives');
    expect(natureOf('shell').trait).toBe('armoured');
    expect(lineOf('shell')).toContain('Armour');
  });

  it('is among the towers of the land where any of them helps', () => {
    for (const kind of Object.keys(ENEMIES) as EnemyKind[])
      for (const open of [['arrow'], ['arrow', 'frost'], Object.keys(TOWERS)] as TowerKind[][]) {
        const { stops } = natureOf(kind, open);
        const all = natureOf(kind).stops;
        const helps = all.some((tower) => open.includes(tower));
        if (helps)
          expect(
            stops.every((tower) => open.includes(tower)),
            `${kind} with ${open}`,
          ).toBe(true);
        // Nothing of the land does: then the land asks for what it does not have, and that is said.
        else expect(stops).toEqual(all);
      }
  });
});

describe('who got through', () => {
  it('is told by the lives it cost, the worst first, and no more than asked for', () => {
    expect(worstOf({ walker: 5, brute: 2, runner: 4, shell: 0 }, 3)).toEqual([
      { kind: 'brute', count: 2 },
      { kind: 'walker', count: 5 },
      { kind: 'runner', count: 4 },
    ]);
    expect(worstOf({ walker: 5, brute: 2 }, 1)).toEqual([{ kind: 'brute', count: 2 }]);
    expect(worstOf({}, 3)).toEqual([]);
  });
});

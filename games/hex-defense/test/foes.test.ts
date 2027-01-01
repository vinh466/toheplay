// What the game says of an enemy is what its page says (docs/product/games/hex-defense.md, "Enemies"), though it is read
// off the numbers of the rules. Where the two part, somebody changed one of them: then this must be looked at, not bent.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { natureOf, worstOf } from '../client/hud/foes.ts';
import { copyFor } from '../client/ui/copy.ts';
import { JOURNEY_WORDS } from '../client/ui/journey-words.ts';
import { ENEMIES, type EnemyKind, isBoss, isShooterKind, TOWERS, type TowerKind } from '../content/units.ts';
import { calledBy } from '../rules/deeds.ts';

const page = readFileSync(new URL('../../../docs/product/games/hex-defense.md', import.meta.url), 'utf8');
/** The page's table of bosses: what one does, what it asks for, and the lives it costs. */
const bosses = [...page.matchAll(/^\| \*\*([^*]+)\*\* \| ([^|]+) \| ([^|]+) \| (\d+) \|$/gm)].map(
  ([, name = '', does = '', , harm]) => ({ name, does, harm: Number(harm) }),
);
const ALL = Object.keys(ENEMIES) as EnemyKind[];
const called = new Set(ALL.map((kind) => calledBy(kind)?.kind));
/** The towers that shoot, each with the word the page has for it: `| **Cung** (bow) |`. */
const NAMES = (Object.keys(TOWERS) as TowerKind[]).filter(isShooterKind).map((tower) => {
  const [, name = `no row for ${tower}`] =
    page.split(`| **${copyFor('vi').towers[tower]}** (`)[1]?.match(/^(\w+)\)/) ?? [];
  return { name, tower };
});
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
    const alone = ALL.filter((kind) => !isBoss(kind) && !called.has(kind));
    expect(seen.map(({ kind }) => kind).sort(), 'every enemy is on the page').toEqual(alone.sort());
    const odds = seen.flatMap(({ kind, asks }) => {
      const named = NAMES.filter(({ name }) => asks.includes(name)).map(({ name }) => name);
      const { stops = [], isPair } = natureOf(kind);
      const counted = NAMES.filter(({ tower }) => stops.includes(tower)).map(({ name }) => name);
      const isSame = named.join() === counted.join() && isPair === asks.includes(' with ');
      if (isSame && (named.length > 0 || asks.includes('any tower'))) return [];
      return [
        `${kind}: its row asks for "${asks}", the numbers say ${counted.join(isPair ? ' with ' : ', ') || 'any tower'}`,
      ];
    });
    expect(odds, 'docs/product/games/hex-defense.md, Enemies').toEqual([]);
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
    for (const kind of ALL.filter((one) => !isBoss(one) && !called.has(one)))
      for (const open of [['arrow'], ['arrow', 'frost'], Object.keys(TOWERS)] as TowerKind[][]) {
        const { stops = [] } = natureOf(kind, open);
        const { stops: all = [] } = natureOf(kind);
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

describe('the line that says what stops it', () => {
  const lineOf = (kind: EnemyKind, open: readonly TowerKind[], locale: 'vi' | 'en' = 'vi') => {
    const { stops = [], isPair } = natureOf(kind, open);
    return JOURNEY_WORDS[locale].stops(
      stops.map((tower) => copyFor(locale).towers[tower]),
      isPair,
    );
  };

  it('tells two that do it together from others of whom any will do', () => {
    const before: TowerKind[] = ['arrow', 'cannon', 'frost'];
    const all: TowerKind[] = [...before, 'poison'];
    expect(lineOf('brute', before)).toBe('Sợ Băng đi với Pháo');
    expect(lineOf('brute', all)).toBe('Sợ Băng đi với Pháo hoặc Độc');
    expect(lineOf('brute', ['frost', 'poison'])).toBe('Sợ Băng hoặc Độc');
    expect(lineOf('brute', all, 'en')).toBe('Stopped by Frost with Cannon or Poison');
    expect(lineOf('shell', before)).toBe('Sợ Pháo');
    expect(lineOf('shell', all)).toBe('Sợ Pháo hoặc Độc');
    for (const open of [before, all]) expect(lineOf('runner', open)).toBe('Sợ Cung');
    expect(lineOf('walker', all)).toBe('Tháp nào cũng chặn được');
  });

  it('tells of who is too quick for poison too, where there is any', () => {
    const goodOf = (open: readonly TowerKind[], locale: 'vi' | 'en' = 'vi') => {
      const { trait, harm, escapesPoison } = natureOf('runner', open);
      return JOURNEY_WORDS[locale].good[trait](harm, escapesPoison);
    };
    expect(goodOf(['arrow', 'frost'])).toBe('Nhanh, không sợ băng');
    expect(goodOf(['arrow', 'frost', 'poison'])).toBe('Nhanh, không sợ băng và độc');
    expect(goodOf(['arrow', 'frost', 'poison'], 'en')).toBe('Fast, frost and poison miss them');
    expect(natureOf('shell', ['poison']).escapesPoison).toBe(false);
  });
});

describe('a boss', () => {
  const kinds = ALL.filter(isBoss);

  it('does what the page says of it, and costs what it says', () => {
    for (const kind of kinds) {
      const found = bosses.find(({ name }) => name === copyFor('vi').enemies[kind]);
      expect(found?.harm, kind).toBe(ENEMIES[kind].harm);
      const { trait } = natureOf(kind);
      if (trait === 'calls') expect(found?.does).toMatch(/^Calls five small ones at each quarter of its health lost/);
      else expect(found?.does).toMatch(/^Thick armour; runs once half its health is gone/);
    }
    expect(kinds).toHaveLength(2);
  });

  it('is told of by what it does, and never by what stops it', () => {
    for (const kind of kinds)
      for (const words of Object.values(JOURNEY_WORDS)) {
        const { trait, stops, harm } = natureOf(kind, ['arrow']);
        expect(stops).toBeUndefined();
        expect(words.good[trait](harm)).toContain(String(harm));
      }
  });

  it('has the armour of those it calls told of beforehand, and what stops them never', () => {
    const { trait, harm, callsArmoured } = natureOf('mother');
    expect(callsArmoured).toBe(true);
    expect(JOURNEY_WORDS.vi.good[trait](harm, callsArmoured)).toBe('Mất máu là đẻ con có giáp. Lọt là mất 10 mạng');
    expect(JOURNEY_WORDS.vi.good[trait](harm)).not.toContain('giáp');
    expect(called.size).toBeGreaterThan(1);
    for (const kind of called)
      if (kind) expect(natureOf(kind), kind).toMatchObject({ trait: 'armoured', stops: undefined });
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

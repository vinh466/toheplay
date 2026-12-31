import { describe, expect, it } from 'vitest';
import { FIRST_LEVEL as LEVEL } from '../content/levels.ts';
import { isShooterKind, rangeOf, TOWERS, type TowerKind } from '../content/units.ts';
import { command, fingerprint, healthOf, newGame, type State, step } from '../rules/game.ts';
import { type Hex, hexKey, sameHex } from '../rules/hex.ts';
import type { Level } from '../rules/level.ts';
import { createTrials } from '../rules/trial.ts';
import { LINE_IDS, roadSeen, waveAhead } from '../rules/worth.ts';
import { spots } from './bot.ts';
import { levelOn } from './lands.ts';
import { sketches } from './sketches.ts';

const KINDS = (Object.keys(TOWERS) as TowerKind[]).filter(isShooterKind);
const [best, second] = spots(LEVEL.map) as [Hex, Hex];
const rich = (level: Level = LEVEL): State => ({ ...newGame(level), gold: [100_000] });
const free = (level: Level) => level.map.cells.filter(({ ground }) => ground === 'grass');
const all = ({ crowd, armour, large }: Record<(typeof LINE_IDS)[number], number>) => crowd + armour + large;

describe('what a tower is worth at a cell', () => {
  it('is nothing where it reaches no road, and something where it does', () => {
    const { worthOf } = createTrials(LEVEL);
    for (const cell of free(LEVEL))
      for (const kind of KINDS) {
        const isBeside = roadSeen(LEVEL, cell, rangeOf(TOWERS[kind][0])) > 0;
        const worth = worthOf(rich(), cell, kind, 0);
        if (!isBeside) expect(all(worth), `${kind} on ${hexKey(cell)}`).toBe(0);
        else if (kind !== 'frost') expect(all(worth), `${kind} on ${hexKey(cell)}`).toBeGreaterThan(0);
      }
  });

  it('grows with its level at every cell from which it reaches a road', () => {
    const { worthOf } = createTrials(LEVEL);
    for (const cell of free(LEVEL).filter((_, i) => i % 5 === 0))
      for (const kind of KINDS) {
        const worths = [0, 1, 2].map((level) => all(worthOf(rich(), cell, kind, level)));
        expect(worths, `${kind} on ${hexKey(cell)}`).toEqual(worths.toSorted((a, b) => a - b));
      }
  });

  it('counts what frost does for the cannon beside it', () => {
    const { worthOf } = createTrials(LEVEL);
    const others = free(LEVEL).filter((cell) => !sameHex(cell, best));
    const near = others.find(({ q, r }) => Math.abs(q - best.q) + Math.abs(r - best.r) === 1) ?? second;
    // Of the first wave a cannon fells each with one blow anyway.
    const state = { ...rich(), wave: 5 };
    const alone = worthOf(state, near, 'frost', 0);
    command(LEVEL, state, { type: 'build', player: 0, kind: 'cannon', q: best.q, r: best.r });
    const beside = worthOf(state, near, 'frost', 0);
    for (const line of LINE_IDS) expect(beside[line], line).toBeGreaterThan(1.4 * alone[line]);
  });

  it('gets less against armour with small blows, and falls as the waves grow stronger', () => {
    const { worthOf } = createTrials(LEVEL);
    const { crowd, armour } = worthOf(rich(), best, 'arrow', 0);
    expect(armour).toBeLessThan(crowd / 4);
    const late = { ...rich(), wave: LEVEL.waves.length - 1 };
    expect(worthOf(late, best, 'arrow', 0).crowd).toBeLessThan(crowd);
  });

  it('is what the game then does: a line that walks alone past one bow loses just that', () => {
    // The first wave of soldiers, far apart, past one tower that is too weak to fell any: what they lose is what it is
    // worth to a single one, and more of it for each that follows.
    const [group] = LEVEL.waves[0]?.groups ?? [];
    if (!group) throw new Error('no wave');
    const strong: Level = {
      ...LEVEL,
      strength: 100_000,
      waves: [{ ...(LEVEL.waves[0] as Level['waves'][number]), groups: [{ ...group, enemy: 'brute', count: 1 }] }],
    };
    const state = rich(strong);
    command(strong, state, { type: 'build', player: 0, kind: 'cannon', q: best.q, r: best.r });
    const told = createTrials(strong).worthOf({ ...rich(strong) }, best, 'cannon', 0).large;
    command(strong, state, { type: 'wave', player: 0 });
    let least = Number.POSITIVE_INFINITY;
    for (let i = 0; i < 20_000 && state.phase === 'wave'; i++) {
      step(strong, state);
      for (const { health } of state.foes) least = Math.min(least, health);
    }
    const health = healthOf(strong, 1, 'brute');
    expect(told).toBeGreaterThan(0);
    // The trial begins a little before the reach and not at the gate, so one shot may fall otherwise.
    expect(Math.abs((health - least) / health - told) * health).toBeLessThanOrEqual(TOWERS.cannon[0]?.damage ?? 0);
  });

  it('watches the road as far as a bolt flies: what it is worth is what a wave loses to it', () => {
    // One long line, too strong to fall, and one tower that has the form.
    const group = { enemy: 'walker', count: 9, gap: 16, after: 0, gate: 0 } as const;
    const level: Level = {
      ...LEVEL,
      strength: 100_000,
      waves: [{ ...(LEVEL.waves[0] as Level['waves'][number]), groups: [group] }],
    };
    let [told, took] = [0, 0];
    for (const { q, r } of spots(level.map).slice(0, 12)) {
      const state = rich(level);
      const tower = { q, r, kind: 'arrow', level: 2, player: 0, form: 'bolt', spent: 0, cooldown: 0 } as const;
      told += createTrials(level).worthOf(state, tower, 'arrow', 2, 'bolt').crowd;
      state.towers = [{ ...tower }];
      command(level, state, { type: 'wave', player: 0 });
      for (let i = 0; i < 20_000 && state.phase === 'wave'; i++)
        for (const event of step(level, state))
          if (event.type === 'hit') took += event.took / healthOf(level, 1, 'walker');
    }
    expect(told / took).toBeGreaterThan(0.93);
    expect(told / took).toBeLessThan(1.07);
  });

  it('changes nothing in the game', () => {
    const state = rich();
    command(LEVEL, state, { type: 'build', player: 0, kind: 'frost', q: best.q, r: best.r });
    command(LEVEL, state, { type: 'wave', player: 0 });
    for (let i = 0; i < 200; i++) step(LEVEL, state);
    const before = fingerprint(state);
    const { worthOf } = createTrials(LEVEL);
    for (const kind of KINDS) worthOf(state, second, kind, 1);
    expect(fingerprint(state)).toBe(before);
  });

  it('is asked about the wave one would meet', () => {
    expect(waveAhead(LEVEL, { phase: 'ready', wave: 0 })).toBe(1);
    expect(waveAhead(LEVEL, { phase: 'wave', wave: 3 })).toBe(3);
    expect(waveAhead(LEVEL, { phase: 'ready', wave: LEVEL.waves.length })).toBe(LEVEL.waves.length);
  });

  it('costs no more than a few waves, also on the largest lands and among many towers', () => {
    // Held against the rules on the same machine, not against a clock: GitHub's take 60 to 190 ms for what takes 15
    // elsewhere. The pace on a slow phone is measured in a browser (test/acting.ts).
    const WAVES = 10;
    const timeOf = (run: () => void) => {
      const from = performance.now();
      run();
      return performance.now() - from;
    };
    const crowded = rich();
    spots(LEVEL.map)
      .slice(0, 30)
      .forEach(({ q, r }, i) => {
        command(LEVEL, crowded, { type: 'build', player: 0, kind: KINDS[i % 3] as TowerKind, q, r });
      });
    const wave = () => {
      const state = structuredClone(crowded);
      state.wave = 7;
      command(LEVEL, state, { type: 'wave', player: 0 });
      for (let i = 0; i < 1200; i++) step(LEVEL, state);
    };
    for (let i = 0; i < 5; i++) wave();
    const took: { land: string; most: number }[] = [];
    for (const { name, map } of sketches()) {
      const level = levelOn(map);
      const state = rich(level);
      const cells = spots(level.map);
      cells.slice(0, 40).forEach(({ q, r }, i) => {
        command(level, state, { type: 'build', player: 0, kind: KINDS[i % 3] as TowerKind, q, r });
      });
      const once = (cell: Hex) => timeOf(() => createTrials(level).worthOf(state, cell, 'cannon', 0)) / timeOf(wave);
      const times = cells.slice(40, 52).map((cell) => {
        let best = once(cell);
        // What is slow by itself is slow each time; a machine that stopped for a moment is not.
        for (let i = 0; i < 3 && best >= WAVES; i++) best = Math.min(best, once(cell));
        expect(best, `${name}, ${hexKey(cell)}`).toBeLessThan(WAVES);
        return best;
      });
      took.push({ land: name, most: Math.max(0, ...times) });
    }
    const slowest = took.toSorted((a, b) => b.most - a.most)[0];
    console.info('a card at most:', slowest, 'waves');
  });
});

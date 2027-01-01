// The numbers over the enemies (client/scene/numbers.ts), as far as they can be asked without a graphics card: that they
// say what was dealt, that they can be told apart and read. How they look and what they cost: numbering.ts, costing.ts.
import { contrastRatio } from '@toheplay/ui/contrast';
import type { BufferAttribute, Color, Mesh } from 'three';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { TOWER_LOOKS } from '../client/scene/looks.ts';
import {
  ADDS_UP_MS,
  COLD,
  type Counted,
  createNumbers,
  DULL,
  EDGE,
  type Hit,
  LEAST,
  MOST_NUMBERS,
} from '../client/scene/numbers.ts';
import { LEVELS } from '../content/levels.ts';
import { type GameEvent, step } from '../rules/game.ts';
import { UNIT } from '../rules/hex.ts';
import type { Level } from '../rules/level.ts';
import { inTheThick } from './bot.ts';

const LEVEL = LEVELS[0] as Level;
const STEP_MS = 50;

// Without a pen the picture of the digits stays empty.
beforeAll(() => {
  vi.stubGlobal('document', { createElement: () => ({ getContext: () => null }) });
});
afterAll(() => {
  vi.unstubAllGlobals();
});

/** Numbers on a glass of 1000 points where a cell is 100 wide; everything written, by when it came. */
function open(how: Counted, calm = false) {
  const hand = { now: 5000 };
  const numbers = createNumbers({ family: 'none', calm, clock: () => hand.now });
  numbers.draw(1000, 1000, 1);
  const { geometry } = numbers.mesh as Mesh;
  const [place, look, ink] = ['place', 'look', 'ink'].map((name) => geometry.getAttribute(name) as BufferAttribute);
  const all = new Map<string, { value: number; size: number; until: number; lift: number; born: number }>();
  return {
    ...{ hand, numbers, all },
    hear(events: readonly GameEvent[]) {
      numbers.hear(events, how, LEVEL.map, (x, z) => ({ x: 500 + x * 50, y: 500 + z * 50 }));
      for (let slot = 0; slot < MOST_NUMBERS; slot++) {
        const [born, long] = [place?.getW(slot) ?? 0, look?.getW(slot) ?? 0];
        if (!long) continue;
        const { value, size } = { value: look?.getX(slot) ?? 0, size: look?.getZ(slot) ?? 0 };
        all.set(`${slot} ${born}`, { value, size, born, until: born + long, lift: ink?.getW(slot) ?? 0 });
      }
    },
    said: () => [...all.values()].map(({ value }) => value),
  };
}
const sum = (list: readonly number[]) => list.reduce((all, one) => all + one, 0);
const blow = (more: Partial<Hit> = {}): Hit => ({
  ...{ type: 'hit', kind: 'arrow', from: { q: 0, r: 0 }, player: 0, id: 1, enemy: 'walker' },
  ...{ at: { q: 0, r: 0 }, took: 10, added: 0, brokeIce: false, isBlunted: false, isDark: false, isFall: false },
  ...more,
});

describe('the numbers over the enemies', () => {
  it('say in a whole wave what was dealt, each blow or added up', () => {
    for (const how of ['each', 'sum'] as const) {
      const state = inTheThick(LEVEL, 6, 4, 0);
      const { hand, hear, said } = open(how);
      let [dealt, blows] = [0, 0];
      while (state.phase === 'wave') {
        const events = step(LEVEL, state);
        hand.now += STEP_MS;
        hear(events);
        for (const event of events) if (event.type === 'hit') [dealt, blows] = [dealt + event.took, blows + 1];
      }
      expect(dealt).toBeGreaterThan(300);
      if (how === 'each') expect([sum(said()), said().length]).toEqual([dealt, blows]);
      else {
        expect(sum(said())).toBeLessThanOrEqual(dealt);
        // Only what was too little to write, over who got through, is missing.
        expect(sum(said())).toBeGreaterThan(dealt - LEAST * 40);
        expect(said().length).toBeLessThan(blows * 0.8);
      }
    }
  });

  it('are one for blows that come together, which stays where it is', () => {
    const { hand, hear, all, said } = open('sum');
    hear([blow()]);
    const [first] = [...all.values()];
    hand.now += ADDS_UP_MS - 1;
    hear([blow({ took: 7 })]);
    expect(said()).toEqual([17]);
    expect([...all.values()][0]?.born, 'it does not come anew').toBe(first?.born);
    hand.now += 2;
    hear([blow({ took: 5 }), blow({ id: 2, took: 6 })]);
    expect(said()).toEqual([17, 5, 6]);
  });

  it('wait until there is something to write, and lose nothing', () => {
    const { hand, hear, said } = open('sum');
    for (let i = 0; i < 3; i++) {
      hear([blow({ took: 1 })]);
      hand.now += 1000;
    }
    expect(said()).toEqual([]);
    hear([blow({ took: 1 })]);
    expect(said()).toEqual([LEAST]);
    hear([blow({ id: 2, took: 1, isFall: true })]);
    expect(said(), 'a fall is always told').toEqual([LEAST, 1]);
  });

  it('tell only of falls when asked to', () => {
    const { hear, said } = open('falls');
    hear([blow({ took: 10 }), blow({ took: 3, isFall: true }), blow({ id: 2, took: 9 })]);
    expect(said()).toEqual([13]);
  });

  it('never stand on one another when many are struck at once', () => {
    for (const calm of [false, true]) {
      const { hear, all } = open('each', calm);
      hear(Array.from({ length: 5 }, (_, id) => blow({ id, took: 20 + id })));
      const shown = [...all.values()].toSorted((a, b) => a.lift - b.lift);
      expect(shown).toHaveLength(5);
      shown.forEach(({ lift, size }, i) => {
        const before = shown[i - 1];
        if (before) expect(lift - before.lift).toBeGreaterThanOrEqual(Math.min(size, before.size) * 0.85);
      });
    }
  });

  it('are larger for more and for a fall, and small when armour took it', () => {
    const sizeOf = (more: Partial<Hit>) => {
      const { hear, all } = open('each');
      hear([blow(more)]);
      return [...all.values()][0]?.size ?? 0;
    };
    const plain = sizeOf({});
    expect(sizeOf({ took: 200 })).toBeGreaterThan(plain);
    expect(sizeOf({ isFall: true })).toBeGreaterThan(plain);
    expect(sizeOf({ isBlunted: true })).toBeLessThan(plain);
    expect(sizeOf({ took: 90_000, isFall: true })).toBeLessThanOrEqual(24);
  });

  it('are small and dull for poison, which works each second in each of a crowd, but for the fall of one', () => {
    const own = { kind: 'poison', isPoison: true } as const;
    for (const how of ['each', 'sum'] as const) {
      const written = (...blows: Partial<Hit>[]) => {
        const { hear, all, said } = open(how);
        hear(blows.map(blow));
        return { said: said(), size: [...all.values()].at(-1)?.size ?? 0 };
      };
      const [dart, poison] = [written({ kind: 'poison' }), written(own)];
      expect(poison.said, 'it tells no less').toEqual(dart.said);
      expect(poison.size).toBeLessThan(0.85 * dart.size);
      expect(written({ ...own, isFall: true }).size).toBeGreaterThan(dart.size);
      if (how === 'sum') expect(written(own, {}).size, 'another struck it too').toBeGreaterThanOrEqual(dart.size);
    }
    const strongOf = (colour: Color) => contrastRatio(`#${colour.getHexString()}`, `#${EDGE.getHexString()}`);
    for (const kind of ['arrow', 'cannon', 'frost'] as const)
      expect(strongOf(TOWER_LOOKS.poison.number), kind).toBeLessThan(strongOf(TOWER_LOOKS[kind].number));
  });

  it('take no more than their room, and nobody’s place out of sight', () => {
    const { numbers, hear, said } = open('each');
    hear(Array.from({ length: 300 }, (_, id) => blow({ id })));
    expect((numbers.mesh as Mesh & { geometry: { instanceCount: number } }).geometry.instanceCount).toBe(MOST_NUMBERS);
    const far = open('each');
    far.hear([blow({ at: { q: 90 * UNIT, r: 0 } })]);
    expect(far.said()).toEqual([]);
    expect(said().length).toBeGreaterThan(0);
  });

  it('ask for pictures only while one is seen', () => {
    const { hand, numbers, hear } = open('sum');
    expect(numbers.busy, 'its first picture was drawn').toBe(false);
    numbers.draw(1000, 1000, 1);
    expect(numbers.mesh.visible).toBe(false);
    hear([blow()]);
    expect(numbers.busy).toBe(true);
    numbers.draw(1000, 1000, 1);
    expect(numbers.mesh.visible).toBe(true);
    hand.now += 1000;
    expect(numbers.busy, 'it is over, but still in the last picture').toBe(true);
    numbers.draw(1000, 1000, 1);
    expect(numbers.mesh.visible).toBe(false);
    expect(numbers.busy, 'and now it is not').toBe(false);
    hear([blow({ id: 2 })]);
    numbers.clear();
    expect(numbers.busy, 'another game, and nothing of the one before was drawn').toBe(false);
    hear([blow({ id: 3 })]);
    numbers.draw(1000, 1000, 1);
    numbers.clear();
    expect(numbers.busy, 'another game, with a number still in the picture').toBe(true);
    numbers.draw(1000, 1000, 1);
    expect(numbers.busy).toBe(false);
  });

  it('stand out by 4.5 to 1 from their own edge, so on every land and at every hour', () => {
    const edge = `#${EDGE.getHexString()}`;
    const inks = {
      DULL,
      COLD,
      ...Object.fromEntries(
        Object.entries(TOWER_LOOKS).flatMap(([k, look]) => ('number' in look ? [[k, look.number]] : [])),
      ),
    };
    for (const [what, ink] of Object.entries(inks)) {
      const ratio = contrastRatio(`#${ink.getHexString()}`, edge);
      expect({ what, isEnough: ratio >= 4.5 }).toEqual({ what, isEnough: true });
    }
  });
});

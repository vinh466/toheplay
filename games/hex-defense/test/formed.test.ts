// The looks that come late, of the last forms and of the tower that poisons: when they are here, how large they are, and
// how they are drawn.
import { readFileSync } from 'node:fs';
import { BufferGeometry, InstancedMesh, Matrix4, MeshBasicMaterial, Scene, Vector3 } from 'three';
import { describe, expect, it, vi } from 'vitest';
import { createActors } from '../client/scene/actors.ts';
import { TILT } from '../client/scene/camera.ts';
import type { Crowd } from '../client/scene/crowd.ts';
import {
  type FormsFile,
  HIGHEST,
  lookNamed,
  lookOf,
  nameOf,
  needsForms,
  seekForms,
  shotOf,
} from '../client/scene/formed.ts';
import { ENEMY_LOOKS, TOWER_LOOKS } from '../client/scene/looks.ts';
import { loadMonsters } from '../client/scene/monsters.ts';
import { BALL } from '../client/scene/workings.ts';
import { CALM, FORM_IDS, FORMS, type FormId } from '../content/forms.ts';
import { FIRST_LEVEL, levelById } from '../content/levels.ts';
import { ENEMIES, type EnemyKind, isBoss, TOWERS, type TowerKind } from '../content/units.ts';
import { type Foe, newGame, type State, type Tower } from '../rules/game.ts';
import { type Hex, UNIT } from '../rules/hex.ts';
import type { Level } from '../rules/level.ts';
import { spots } from './bot.ts';
import { pieces } from './drawing.ts';

const LEVEL = levelById('duong-tach') as Level;
const POISONS = TOWERS.poison.map((_, level) => ({ kind: 'poison', level }) as const);
const ALL = Object.values(TOWER_LOOKS).flatMap(({ forms }) => forms);

/** What stands and what turns of it, each with its own height above the ground. */
const sizeOf = ({ stands, turns }: (typeof ALL)[number]) => {
  const parts = [{ model: stands, at: 0 }, ...(turns ? [turns] : [])];
  return parts.reduce(
    ({ high, wide }, { model, at }) => {
      const place = model(pieces).getAttribute('position');
      for (let i = 0; i < place.count; i++) {
        high = Math.max(high, at + place.getY(i));
        wide = Math.max(wide, Math.hypot(place.getX(i), place.getZ(i)));
      }
      return { high, wide };
    },
    { high: 0, wide: 0 },
  );
};

describe('the tower that poisons', () => {
  const [plain, outlines] = [POISONS.map(lookOf), POISONS.map(nameOf)];

  it('asks for its own look on a land that has it, as last forms do, and on no other', () => {
    expect(needsForms(LEVEL)).toBe(true);
    expect(needsForms(FIRST_LEVEL)).toBe(false);
    expect(needsForms({ ...FIRST_LEVEL, towers: [...FIRST_LEVEL.towers, 'poison'] })).toBe(true);
  });

  it('is its plain outline until then, and after that another picture at each level, higher and wider than before', async () => {
    expect(plain).toEqual(TOWER_LOOKS.poison.forms);
    expect(outlines).toEqual(['poison0', 'poison1', 'poison2']);
    await seekForms();
    const names = POISONS.map(nameOf);
    expect(new Set(names).size).toBe(3);
    for (const name of names) expect(name).not.toMatch(/^poison\d$/);
    const looks = POISONS.map(lookOf) as (typeof ALL)[number][];
    expect(names.map(lookNamed)).toEqual(looks);
    const sizes = looks.map(sizeOf);
    for (const [i, { top }] of looks.entries()) {
      const { high, wide } = sizes[i] as (typeof sizes)[number];
      expect(high).toBeGreaterThan(top - 0.2);
      expect(high).toBeLessThan(top + 0.2);
      expect(top).toBeLessThanOrEqual(HIGHEST);
      expect(wide).toBeLessThan(1.3);
      expect(top).toBeGreaterThan(looks[i - 1]?.top ?? 0);
      // So what one may touch and what is shown before are near to each other.
      expect(Math.abs(top - (plain[i]?.top ?? 0))).toBeLessThan(0.5);
    }
  });
});

describe('a last form', () => {
  const owl = { kind: 'arrow', level: 2, form: 'owl' } as const;
  // Asked while this file is read, for nothing takes the looks away again.
  const before = { name: nameOf(owl), named: lookNamed('owl'), look: lookOf(owl), shot: shotOf('arrow', 'owl') };

  it('looks like the highest level until its look is there, and shoots like it', async () => {
    const { arrow } = TOWER_LOOKS;
    expect(before).toEqual({ name: 'arrow2', named: undefined, look: arrow.forms[2], shot: arrow.shot });
    await seekForms();
    expect(nameOf(owl)).toBe('owl');
    expect(lookNamed('owl')).toBe(lookOf(owl));
    expect(nameOf({ kind: 'arrow', level: 2 })).toBe('arrow2');
    expect(lookNamed('arrow2')).toBe(TOWER_LOOKS.arrow.forms[2]);
    for (const form of FORM_IDS) {
      const { of: kind } = FORMS[form];
      const own = lookOf({ kind, level: TOWERS[kind].length - 1, form });
      expect(own, form).toBeDefined();
      expect(ALL, form).not.toContain(own);
      expect(shotOf(kind, form), form).not.toBe(TOWER_LOOKS[kind].shot);
    }
    expect(lookOf({ kind: 'arrow', level: 2 }), 'and a level looks as it did').toBe(TOWER_LOOKS.arrow.forms[2]);
  });

  it('is as high as it says, no lower than its tower was, and hides no other cell', async () => {
    await seekForms();
    for (const form of FORM_IDS) {
      const { of: kind } = FORMS[form];
      const look = lookOf({ kind, level: 2, form }) as (typeof ALL)[number];
      const { high, wide } = sizeOf(look);
      expect(high, form).toBeGreaterThan(look.top - 0.2);
      expect(high, form).toBeLessThan(look.top + 0.4);
      expect(look.top, form).toBeGreaterThanOrEqual(TOWER_LOOKS[kind].forms[2]?.top ?? 9);
      expect(wide, form).toBeLessThan(1.45);
    }
    for (const { top } of [...ALL, ...FORM_IDS.map((form) => lookOf({ kind: FORMS[form].of, level: 2, form }))].filter(
      (look) => look !== undefined,
    ))
      expect(top).toBeLessThanOrEqual(HIGHEST);
  });
});

describe('the picture of last forms', () => {
  const drawn = (calm = false) => {
    const scene = new Scene();
    const material = () => new MeshBasicMaterial();
    const stone = material();
    const walking = material;
    const others = { smooth: material(), flat: material(), glowing: material(), shade: material() };
    const materials = { stone, ...others, walking, showNight: () => {} };
    const own = { ...pieces, monsters: {} };
    const actors = createActors(scene, LEVEL.map, own, materials, { value: 1 }, calm);
    const shown = () =>
      scene.children.filter(
        (each): each is InstancedMesh => each instanceof InstancedMesh && each.material === stone && each.count > 0,
      );
    return { actors, shown };
  };
  const standing = (towers: readonly { kind: TowerKind; form: (typeof FORM_IDS)[number] }[]): State => {
    const state = newGame(LEVEL);
    const free = spots(LEVEL.map);
    state.towers = towers.map((tower, i) => {
      const { q, r } = free[i] ?? { q: 0, r: 0 };
      return { ...tower, q, r, level: 2, player: 0, spent: 0, cooldown: 0 };
    });
    return state;
  };

  it('has each of a form in one call, whose shape is made when the first of it stands', async () => {
    await seekForms();
    const { actors, shown } = drawn();
    actors.draw(newGame(LEVEL), 1, 0);
    expect(shown()).toHaveLength(0);
    const all = FORM_IDS.map((form) => ({ kind: FORMS[form].of, form }));
    actors.draw(standing([...all, ...all]), 1, 0);
    const turning = all.filter(({ kind, form }) => lookOf({ kind, level: 2, form })?.turns).length;
    expect(shown().map(({ count }) => count)).toEqual(Array(FORM_IDS.length + turning).fill(2));
    const before = shown().map(({ geometry }) => geometry);
    actors.draw(standing(all), 1, 0);
    expect(shown().every(({ geometry }) => geometry instanceof BufferGeometry && before.includes(geometry))).toBe(true);
  });

  it('has snow that circles as the game goes on, and stands still for who wants no motion', async () => {
    await seekForms();
    const wayOf = (calm: boolean) => {
      const { actors, shown } = drawn(calm);
      const state = standing([{ kind: 'frost', form: 'storm' }]);
      return [0, 20].map((step) => {
        state.step = step;
        actors.draw(state, 1, 0);
        const matrix = new Matrix4();
        shown().at(-1)?.getMatrixAt(0, matrix);
        return new Vector3(1, 0, 0).transformDirection(matrix).x;
      });
    };
    const [first, later] = wayOf(false);
    expect(later).not.toBeCloseTo(first ?? 0, 2);
    const [still, same] = wayOf(true);
    expect(same).toBe(still);
  });
});

describe('what they do on the road', () => {
  /** How many of each are in the picture, in the order in which they were made. */
  const drawnOf = async (change: (state: State) => void, without?: Hex, calm = false) => {
    const file = (await seekForms()) as FormsFile;
    const stone = new MeshBasicMaterial();
    type Add = Crowd['add'];
    const places: Parameters<Add>[] = [];
    const crowd = (add: Add) => {
      const mesh = new InstancedMesh(new BufferGeometry(), stone, 1);
      return { mesh, clear() {}, add, commit() {}, dispose() {} };
    };
    const counts = new Map<string, number>();
    const names = ['flames', 'blocks', 'spikes', 'crowns'];
    const counted = (name: string) =>
      crowd((...where) => {
        counts.set(name, (counts.get(name) ?? 0) + 1);
        places.push(where);
      });
    const workings = file.createWorkings({
      ...{ map: LEVEL.map, stone, most: 9, calm, pieces, smooth: stone, walking: () => stone },
      ...{ show: () => {}, own: () => {} },
      shots: { ball: counted('balls'), bolt: counted('darts') },
      crowdOf: () => counted(names.shift() ?? 'more'),
      at: ({ q, r }) => ({ x: q / UNIT, y: 0, z: r / UNIT }),
      dim: (colour) => colour,
      shotOf: (form) => file.FORM_LOOKS[form].shot,
    });
    const state = { ...newGame(LEVEL), phase: 'wave' as const, step: 100 };
    change(state);
    const light = crowd(() => {});
    const eye = { liftOf: () => 0, sees: () => true, isNear: true, without };
    workings.draw(state, 1, 0, eye, { pools: light, halos: light, bars: light });
    return { counts: Object.fromEntries(counts), countsNow: () => Object.fromEntries(counts), places, workings };
  };
  const at = { q: 5 * UNIT, r: 5 * UNIT };
  const shotBy = (form: FormId) => ({
    ...{ kind: FORMS[form].of, form, level: 2, player: 0, target: 1, at },
    ...{ from: { q: 4, r: 4 }, fired: 98, lands: 102 },
  });

  it('is a fire while it burns, a volley of three for each it takes, and one shot for all others but the snow', async () => {
    const fire = { kind: 'cannon' as const, form: 'oil' as const, player: 0, from: { q: 4, r: 4 }, fired: 80, at };
    const { counts } = await drawnOf((state) => {
      state.fires = [{ ...fire, until: 130 }];
    });
    expect(counts.flames).toBeGreaterThan(5);
    const of = async (form: FormId) => (await drawnOf((state) => state.shots.push(shotBy(form)))).counts;
    expect(await of('rain')).toEqual({ darts: 3 });
    for (const form of ['bolt', 'owl'] as const) expect(await of(form), form).toEqual({ darts: 1 });
    for (const form of ['oil', 'great', 'cluster', 'freeze', 'brittle'] as const)
      expect(await of(form), form).toEqual({ balls: 1 });
    expect(await of('storm')).toEqual({});
  });

  it('is snow about a tower that chills all around, but only while somebody is in it', async () => {
    const cell = LEVEL.map.roads[0]?.cells[4] ?? { q: 0, r: 0 };
    const tower = { kind: 'frost', form: 'storm', level: 2, player: 0, spent: 0, cooldown: 0 } as const;
    const foe = { road: 0, distance: 4 * UNIT } as Foe;
    const snow = async (distance: number) =>
      (
        await drawnOf((state) => {
          state.towers = [{ ...tower, q: cell.q, r: cell.r }];
          state.foes = [{ ...foe, distance }];
        })
      ).counts.balls ?? 0;
    expect(await snow(4 * UNIT)).toBeGreaterThan(10);
    expect(await snow(20 * UNIT)).toBe(0);
  });

  it('is a crown over each tower that may take a last form now, but not over one that shows what it would be', async () => {
    const tower = { kind: 'arrow', level: 2, player: 0, spent: 0, cooldown: 0, q: 4, r: 4 } as const;
    const crowns = async (change: Partial<Tower>, gold: number, without?: Hex, hasForms = true) =>
      (
        await drawnOf((state) => {
          if (!hasForms) delete (state as { options?: unknown }).options;
          state.gold = [gold];
          state.towers = [{ ...tower, ...change }];
        }, without)
      ).counts.crowns ?? 0;
    expect(await crowns({}, 999)).toBe(1);
    expect(await crowns({}, 1), 'it cannot be paid').toBe(0);
    expect(await crowns({ level: 1 }, 999), 'it is not at its highest').toBe(0);
    expect(await crowns({ form: 'owl' }, 999), 'it has one').toBe(0);
    expect(
      (await drawnOf((state) => Object.assign(state, { gold: [999], towers: [tower], phase: 'won' }))).counts,
    ).toEqual({});
    expect(await crowns({}, 999, tower), 'another is shown in its place').toBe(0);
    expect(await crowns({}, 999, undefined, false), 'the land has none').toBe(0);
  });

  it('is another ice for who stands still and for who breaks easily, and that of every day for all others', async () => {
    const { workings, counts } = await drawnOf(() => {});
    expect(counts).toEqual({});
    const wears = (foe: Partial<Foe>) => workings.wear(foe as Foe, 0, 0, 0, 1, 0, 0);
    expect(wears({ slow: 9 })).toBe(false);
    expect(wears({ slow: 9, still: CALM }), 'it may be stopped again soon, and walks').toBe(false);
    expect(wears({ slow: 9, still: CALM + 1 })).toBe(true);
    expect(wears({ slow: 9, brittle: 60 })).toBe(true);
  });

  it('is two bubbles, each with a glint, about who is poisoned, in ice or not; for who wants no motion they stay', async () => {
    const poison = { kind: 'poison', level: 0, player: 0, from: at, fired: 0, until: 99 } as const;
    for (const calm of [false, true]) {
      const { workings, countsNow, places } = await drawnOf(() => {}, undefined, calm);
      const wears = (foe: Partial<Foe>, time: number) => workings.wear({ id: 1, ...foe } as Foe, 0, 0, 0, 1, 0, time);
      expect(wears({ slow: 0 }, 0)).toBe(false);
      expect(countsNow()).toEqual({});
      expect(wears({ slow: 0, poison }, 0), 'it is no ice').toBe(false);
      const first = places.splice(0);
      expect(first).toHaveLength(4);
      expect(wears({ slow: 9, poison }, 5)).toBe(false);
      const later = places.splice(0);
      expect(later).toHaveLength(4);
      if (calm) expect(later).toEqual(first);
      else expect(later).not.toEqual(first);
      expect(countsNow()).toEqual({ balls: 8 });
    }
  });

  it('has bubbles as large as the one they are about, so that a boss wears more than dots', async () => {
    const poison = { kind: 'poison', level: 0, player: 0, from: at, fired: 0, until: 999 } as const;
    const { workings, places } = await drawnOf(() => {});
    const largest = (kind: EnemyKind) => {
      const { size } = ENEMY_LOOKS[kind];
      for (let time = 0; time < 70; time++) workings.wear({ id: 1, slow: 0, poison } as Foe, 0, 0, 0, size, 0, time);
      return Math.max(...places.splice(0).map(([, , , , large = 1]) => BALL * large)) / size;
    };
    const kinds = Object.keys(ENEMIES) as EnemyKind[];
    for (const kind of kinds) expect(largest(kind), kind).toBeGreaterThan(0.2);
  });

  it('never lifts a bubble as high as the bar of health, as the camera sees it, over any enemy that has one', async () => {
    vi.stubGlobal('fetch', async (url: URL) => new Response(readFileSync(url)));
    const monsters = await loadMonsters(Object.keys(ENEMIES) as EnemyKind[]);
    vi.unstubAllGlobals();
    const poison = { kind: 'poison', level: 0, player: 0, from: at, fired: 0, until: 999 } as const;
    const { workings, places } = await drawnOf(() => {});
    const seenAt = (y: number, z: number) => y * Math.cos(TILT) - z * Math.sin(TILT);
    for (const kind of (Object.keys(ENEMIES) as EnemyKind[]).filter((one) => !isBoss(one))) {
      const { size } = ENEMY_LOOKS[kind];
      for (let time = 0; time < 70; time++) workings.wear({ id: 1, slow: 0, poison } as Foe, 0, 0, 0, size, 0, time);
      const highest = Math.max(...places.splice(0).map(([, y, z, , large = 1]) => seenAt(y, z) + BALL * large));
      const bar = seenAt(size * (monsters[kind]?.top ?? 0) + (size < 0.3 ? 0.2 : 0.38), 0);
      expect(highest, kind).toBeLessThan(bar - 0.06);
    }
  });
});

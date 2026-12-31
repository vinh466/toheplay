// The looks of the last forms: when they are here, how large they are, and how they are drawn.
import { BufferGeometry, InstancedMesh, Matrix4, MeshBasicMaterial, Scene, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { createActors } from '../client/scene/actors.ts';
import { HIGHEST, hasForms, lookOf, seekForms, shotOf } from '../client/scene/formed.ts';
import { TOWER_LOOKS } from '../client/scene/looks.ts';
import { FORM_IDS, FORMS } from '../content/forms.ts';
import { levelById } from '../content/levels.ts';
import { TOWERS, type TowerKind } from '../content/units.ts';
import { newGame, type State } from '../rules/game.ts';
import type { Level } from '../rules/level.ts';
import { spots } from './bot.ts';
import { pieces } from './drawing.ts';

const LEVEL = levelById('duong-tach') as Level;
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

describe('a last form', () => {
  it('looks like the highest level until its look is there, and shoots like it', async () => {
    expect(hasForms()).toBe(false);
    expect(lookOf({ kind: 'arrow', level: 2, form: 'owl' })).toBe(TOWER_LOOKS.arrow.forms[2]);
    expect(shotOf('arrow', 'owl')).toBe(TOWER_LOOKS.arrow.shot);
    await seekForms();
    expect(hasForms()).toBe(true);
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

// What answers a shot, a blow and an order: how a tower moves, what flies, what is heard, and which picture suits a
// device. How it looks and sounds is for people: tools/try.ts, and the sounds in client/sound.
import { statSync } from 'node:fs';
import { InstancedMesh, Matrix4, MeshBasicMaterial, Scene, Vector3 } from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createPace } from '../client/pace.ts';
import { createSparks, MOST_SPARKS, SPARK_MS } from '../client/scene/sparks.ts';
import { createStir, GROW_MS, KICK_MS } from '../client/scene/stir.ts';
import { AMBER } from '../client/scene/towers/parts.ts';
import { EFFECT_NAMES, EFFECTS } from '../client/sound/effects.ts';
import { LOOPS } from '../client/sound/loops.ts';
import { soundsOf } from '../client/sound/sound.ts';
import { FIRST_LEVEL as LEVEL } from '../content/levels.ts';
import { ENEMIES, type EnemyKind, isBoss, isShooterKind, TOWERS, type TowerKind } from '../content/units.ts';
import { newGame, type State } from '../rules/game.ts';
import { UNIT } from '../rules/hex.ts';
import { HOURS } from '../rules/level.ts';
import type { Cell } from '../rules/map.ts';
import { loudestOf, mix } from '../tools/bake-sounds.ts';
import { RECIPES } from '../tools/sounds.ts';
import { spots } from './bot.ts';
import { landOf, sceneOn } from './drawing.ts';

const TOWER = { q: 1, r: 2 };
const OTHER = { q: 2, r: 1 };

describe('a tower', () => {
  it('is thrown back at once by its shot, and comes to rest', () => {
    const stir = createStir();
    stir.fired(TOWER, 1000);
    const kicks = [1000, 1060, 1120, 1000 + KICK_MS].map((now) => stir.stanceOf(TOWER, now).kick);
    expect(kicks[0]).toBe(1);
    expect(kicks).toEqual(kicks.toSorted((a, b) => b - a));
    expect(kicks.at(-1)).toBe(0);
    expect(stir.stanceOf(OTHER, 1000)).toEqual({ kick: 0, tall: 1 });
    stir.rest(1000 + KICK_MS);
    expect(stir.busy).toBe(false);
  });

  it('grows when it is built, less when it is raised, and is then as high as it should be', () => {
    const stir = createStir();
    stir.grows(TOWER, 'build', 1000);
    stir.grows(OTHER, 'upgrade', 1000);
    // The picture may be a little behind the tap.
    expect(stir.stanceOf(TOWER, 990).tall).toBeCloseTo(0.1, 5);
    expect(stir.stanceOf(OTHER, 1000).tall).toBeGreaterThan(0.7);
    const high = Array.from({ length: 40 }, (_, i) => stir.stanceOf(TOWER, 1000 + (i * GROW_MS) / 39).tall);
    expect(Math.max(...high)).toBeLessThan(1.25);
    expect(high.at(-1)).toBeCloseTo(1, 5);
    expect(stir.isGrowing).toBe(true);
    stir.rest(1000 + GROW_MS);
    expect([stir.isGrowing, stir.stanceOf(TOWER, 5000).tall]).toEqual([false, 1]);
  });
});

describe('a tower in the picture', () => {
  const map = landOf('doi-bac-thang');
  const cell = spots(map)[0] as Cell;
  const { q, r } = cell;
  const state: State = {
    ...newGame({ ...LEVEL, map }),
    towers: [{ q, r, kind: 'arrow', level: 0, player: 0, spent: 50, cooldown: 0 }],
  };
  afterEach(() => void vi.unstubAllGlobals());

  it('throws its shadow anew when it has grown, and then nothing more is drawn', () => {
    const { scene, seen } = sceneOn(map);
    scene.resize(600, 800);
    scene.draw({ ...state, towers: [] }, 1, 900, undefined);
    scene.answer({ type: 'build', player: 0, q, r, kind: 'arrow' }, 1000);
    const cast = [1010, 1100, 1300, 1000 + GROW_MS, 1000 + SPARK_MS, 2000].map((now) => {
      scene.draw(state, 1, now, undefined);
      return seen.cast;
    });
    expect(cast).toEqual([true, false, false, true, false, false]);
    expect(scene.busy).toBe(false);
  });

  it('is not hidden while it grows by what it may be next', () => {
    const { scene, last } = sceneOn(map);
    scene.resize(600, 800);
    const preview = { hex: cell, range: 0, ghost: { kind: 'arrow', level: 2 }, as: 'mine' } as const;
    const standing = (now: number) => {
      scene.draw({ ...state, towers: state.towers.map((tower) => ({ ...tower, level: 1 })) }, 1, now, preview);
      return last.scene.children.filter((each) => each instanceof InstancedMesh && each.castShadow && each.count > 0)
        .length;
    };
    scene.answer({ type: 'upgrade', player: 0, q, r }, 1000);
    expect(standing(1010)).toBe(1);
    expect(standing(1000 + GROW_MS), 'then it is shown again').toBe(0);
    scene.dispose();
  });
});

describe('what flies', () => {
  const start = () => {
    const scene = new Scene();
    const sparks = createSparks(scene, new MeshBasicMaterial());
    const mesh = scene.children.find((each) => each instanceof InstancedMesh) as InstancedMesh;
    const places = () =>
      Array.from({ length: mesh.count }, (_, i) => {
        const matrix = new Matrix4();
        mesh.getMatrixAt(i, matrix);
        return new Vector3().setFromMatrixPosition(matrix);
      });
    return { sparks, places };
  };
  const SEEN = () => true;
  const what = { x: 5, y: 1, z: 3, colour: AMBER, count: 9, wide: 1, at: 1000 };

  it('goes up and out, never into the ground, and is gone', () => {
    const { sparks, places } = start();
    sparks.throw(what);
    let highest = 0;
    for (let now = 1000; now < 1000 + SPARK_MS; now += 20) {
      sparks.draw(now, SEEN);
      expect(places()).toHaveLength(9);
      for (const { x, y, z } of places()) {
        expect(y).toBeGreaterThanOrEqual(1);
        expect(Math.hypot(x - 5, z - 3)).toBeLessThanOrEqual(1);
        highest = Math.max(highest, y);
      }
    }
    expect(highest).toBeGreaterThan(1.1);
    sparks.draw(1000 + SPARK_MS, SEEN);
    expect([places().length, sparks.busy]).toEqual([0, false]);
  });

  it('can wait for its time, and is not drawn where nobody looks', () => {
    const { sparks, places } = start();
    sparks.throw({ ...what, at: 1500 });
    sparks.draw(1000, SEEN);
    expect([places().length, sparks.busy]).toEqual([0, true]);
    sparks.draw(1510, () => false);
    expect(places()).toHaveLength(0);
    sparks.draw(1510, SEEN);
    expect(places()).toHaveLength(9);
  });

  it('is never more than there is room for, and a third on a weak device', () => {
    const { sparks, places } = start();
    for (let i = 0; i < 40; i++) sparks.throw(what);
    sparks.draw(1010, SEEN);
    expect(places()).toHaveLength(MOST_SPARKS);
    sparks.clear();
    sparks.setFew(true);
    sparks.throw(what);
    sparks.draw(1010, SEEN);
    expect(places()).toHaveLength(3);
  });
});

describe('the sounds', () => {
  const recorded = EFFECT_NAMES.filter((name) => RECIPES[name]);
  const takes = recorded.flatMap((name) => EFFECTS[name].takes.map((take) => ({ name, take })));

  it('lie one after another in the one file, as they were mixed', () => {
    let end = 0;
    for (const { name, take } of takes) {
      if (!(typeof take === 'object' && 'from' in take)) throw new Error('a file of its own');
      expect(take.from, name).toBeGreaterThan(end);
      expect(take.lasts, name).toBe(RECIPES[name]?.lasts);
      end = take.from + take.lasts;
    }
    for (const name of recorded) expect(EFFECTS[name].takes).toHaveLength(RECIPES[name]?.takes ?? 1);
    const { size } = statSync(new URL('../client/sound/effects.mp3', import.meta.url));
    expect(size / 8000, 'the file ends after the last').toBeGreaterThan(end);
  });

  it('take, with the music, no more than the sound may', () => {
    const files = [new URL('../client/sound/effects.mp3', import.meta.url), ...HOURS.map((hour) => LOOPS[hour].file)];
    expect(files.reduce((sum, file) => sum + statSync(file).size, 0)).toBeLessThan(1_500_000);
  });

  it('are mixed at their own speed and time, equally loud, and end softly', () => {
    const rate = 44_100;
    const tone = Float32Array.from({ length: rate }, (_, i) => Math.sin((i / rate) * 440 * 2 * Math.PI));
    const crossings = (samples: Float32Array) =>
      samples.reduce((n, one, i) => n + Number(i > 0 && one * (samples[i - 1] as number) < 0), 0);
    const read = (file: string) => {
      expect(file).toBe('a_2.ogg');
      return tone;
    };
    const once = mix({ layers: [{ file: 'a_#.ogg' }], lasts: 0.4 }, 2, read);
    const fast = mix({ layers: [{ file: 'a_#.ogg', rate: 2, at: 0.2 }], lasts: 0.6 }, 2, read);
    expect(once).toHaveLength(0.4 * rate);
    expect(Math.abs(crossings(fast) - 2 * crossings(once)), 'an octave higher').toBeLessThan(5);
    expect(fast.slice(0, 0.19 * rate).every((sample) => sample === 0)).toBe(true);
    expect(loudestOf(once)).toBeCloseTo(loudestOf(fast), 2);
    expect(Math.abs(once.at(-1) as number)).toBeLessThan(0.001);
    expect(() => mix({ layers: [{ file: 'a_#.ogg' }], lasts: 0.4 }, 2, () => new Float32Array(9))).toThrow();
  });

  it('belong to what happens, and to where', () => {
    const at = { q: 3 * UNIT, r: UNIT / 2 };
    const lost = { took: 5, added: 0, isFall: false };
    const blow = { from: TOWER, player: 0, brokeIce: false, isBlunted: false, isDark: false, ...lost };
    const hit = { type: 'hit', kind: 'cannon', id: 1, enemy: 'walker', at, ...blow } as const;
    expect(soundsOf({ type: 'shot', kind: 'frost', from: TOWER })).toEqual([{ name: 'shot-frost', place: TOWER }]);
    expect(soundsOf(hit), 'what landed is heard already').toEqual([]);
    expect(soundsOf({ ...hit, brokeIce: true, isBlunted: true })).toEqual([
      { name: 'breaks-ice', place: { q: 3, r: 0.5 } },
    ]);
    expect(soundsOf({ ...hit, isBlunted: true })[0]?.name).toBe('off-armour');
    const within = { ...hit, kind: 'poison', isPoison: true } as const;
    expect(soundsOf({ ...within, brokeIce: true }), 'poison works each second, and strikes no ice').toEqual([]);
    expect(soundsOf({ type: 'leak', kind: 'walker' })).toEqual([{ name: 'gets-through' }]);
    // A boss has three of its own, and one hears it come wherever one looks.
    const boss = { id: 1, kind: (Object.keys(ENEMIES) as EnemyKind[]).find(isBoss) as EnemyKind, at: hit.at };
    expect(soundsOf({ type: 'came', ...boss })).toEqual([{ name: 'boss-comes' }]);
    expect(soundsOf({ type: 'deed', ...boss })).toEqual([{ name: 'boss-acts', place: expect.anything() }]);
    expect(soundsOf({ type: 'kill', ...boss })[0]?.name).toBe('boss-falls');
    expect(soundsOf({ type: 'kill', ...boss, kind: 'walker' })[0]?.name).toBe('falls');
    for (const type of ['wave-cleared', 'won', 'lost'] as const)
      expect(EFFECT_NAMES).toContain(soundsOf({ type })[0]?.name);
    for (const kind of (Object.keys(TOWERS) as TowerKind[]).filter(isShooterKind))
      for (const what of ['shot', 'lands'] as const) expect(EFFECT_NAMES).toContain(`${what}-${kind}`);
  });
});

describe('the pace of a device', () => {
  const run = (pace: ReturnType<typeof createPace>, perSecond: number, seconds: number) => {
    for (let i = 0; i < perSecond * seconds; i++) pace.saw(1000 / perSecond);
  };

  it('is that of the last whole wave, without the time the page was away', () => {
    const pace = createPace();
    expect(pace.last).toBeUndefined();
    run(pace, 50, 10);
    pace.saw(90_000);
    expect(pace.last).toBeUndefined();
    pace.end();
    expect(pace.last).toBe(50);
    run(pace, 60, 10);
    pace.end();
    expect(pace.last, 'nothing of the one before').toBe(60);
  });

  it('says nothing of a wave that was left, or was hardly there', () => {
    const pace = createPace();
    run(pace, 20, 30);
    pace.drop();
    run(pace, 60, 10);
    pace.end();
    run(pace, 20, 2);
    pace.end();
    expect(pace.last).toBe(60);
  });
});

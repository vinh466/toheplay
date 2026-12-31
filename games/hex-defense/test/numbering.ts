// Damage over the enemies in a real game, for costing.ts and for whoever wants to look at it: a wave under way on a land
// with towers of every kind, drawn picture by picture at times of its own. It needs a browser.

import { createFigures } from '../client/hud/figures.ts';
import { createHud } from '../client/hud/hud.ts';
import { playing, type Seen } from '../client/hud/what.ts';
import { type Counted, createNumbers, type Numbers } from '../client/scene/numbers.ts';
import { surfaceAt, toWorld } from '../client/scene/place.ts';
import { readPieces } from '../client/scene/reader.ts';
import { createRenderer, createScene } from '../client/scene/scene.ts';
import { copyFor } from '../client/ui/copy.ts';
import { step } from '../rules/game.ts';
import { UNIT } from '../rules/hex.ts';
import type { Hour, Season } from '../rules/level.ts';
import type { Cells } from '../sketch/draw.ts';
import { inTheThick } from './bot.ts';
import { everyMonster } from './everyone.ts';
import { levelOn } from './lands.ts';

export interface Scenery {
  readonly map: Cells;
  readonly season: Season;
  readonly hour: Hour;
  readonly width: number;
  readonly height: number;
  readonly dots: number;
  /** The models and the letters, in base 64. */
  readonly models: string;
  readonly letters: string;
  readonly towers: number;
  /** Which wave, from 1, and how many steps of it are over when it begins. */
  readonly wave: number;
  readonly after: number;
  /** How wide a cell is; without it the whole land. */
  readonly cell?: number;
  readonly how: Counted | 'off';
  readonly calm?: boolean;
}

export const STEP_MS = 50;
const bytesOf = (text: string) => Uint8Array.from(atob(text), (letter) => letter.charCodeAt(0)).buffer;

/** Opens a land with its game, and draws the next picture of it, `ms` later, as often as asked. */
export async function openLand(order: Scenery) {
  const { season, hour, width, height, how, calm = false } = order;
  const face = new FontFace('Nunito', bytesOf(order.letters), { weight: '800' });
  document.fonts.add(await face.load());
  const level = levelOn(order.map, { season, hours: [{ from: 0, hour }] });
  const pieces = { ...(await readPieces(bytesOf(order.models))), monsters: await everyMonster() };
  Object.defineProperty(window, 'devicePixelRatio', { value: order.dots, configurable: true });
  const renderer = createRenderer();
  renderer.domElement.style.cssText = `width: ${width}px; height: ${height}px`;
  document.body.style.margin = '0';
  document.body.replaceChildren(renderer.domElement);
  const scene = createScene(renderer, { map: level.map, season, pieces, calm, onSky: () => {} });
  scene.setHour(hour);
  if (hour === 'night') await scene.loadLight();
  scene.resize(width, height);
  const state = inTheThick(level, order.towers, order.wave, order.after);
  let now = 1000;
  const numbers: Numbers | undefined =
    how === 'off' ? undefined : createNumbers({ family: 'Nunito', calm, clock: () => now });
  scene.lay(numbers);
  if (order.cell) {
    // Where the most of them are.
    const [middle] = state.foes.toSorted((a, b) => b.distance - a.distance).slice(Math.floor(state.foes.length / 2));
    const road = level.map.roads[middle?.road ?? 0]?.cells ?? [];
    const { q = 0, r = 0 } = road[Math.min(road.length - 1, Math.floor((middle?.distance ?? 0) / 1024))] ?? {};
    scene.view.set({ ...toWorld(q, r), cell: order.cell });
  }
  let over = 0;
  return {
    level,
    state,
    scene,
    numbers,
    /** Where something is on the glass, over the ground. */
    onGlass: (q: number, r: number, high: number) => {
      const { x, z } = toWorld(q, r);
      return scene.onScreen(x, z, surfaceAt(level.map, { q, r }) + high);
    },
    next(ms: number): void {
      now += ms;
      over += ms;
      for (; over >= STEP_MS; over -= STEP_MS) {
        const events = step(level, state);
        if (!calm) scene.show(events, now);
        if (how !== 'off') numbers?.hear(events, scene.view.isFar ? 'falls' : how, level.map, scene.onScreen);
      }
      scene.draw(state, over / STEP_MS, calm ? 0 : now, undefined);
    },
    picture: () => renderer.domElement.toDataURL('image/png'),
    close(): void {
      numbers?.dispose();
      scene.dispose();
      renderer.dispose();
    },
  };
}

/** A few pictures, one after another. */
export async function film(order: Scenery, frames: number, ms: number): Promise<string[]> {
  const land = await openLand(order);
  const pictures = Array.from({ length: frames }, () => {
    land.next(ms);
    return land.picture();
  });
  land.close();
  return pictures;
}

const middleOf = (times: number[]) => times.toSorted((a, b) => a - b)[Math.floor(times.length / 2)] ?? 0;
/** Script time of something done again and again, the middle of it, in milliseconds. */
function timed(times: number, act: (i: number) => void): number {
  return middleOf(
    Array.from({ length: times }, (_, i) => {
      const from = performance.now();
      act(i);
      return performance.now() - from;
    }),
  );
}

/** What twelve new numbers cost in a picture, and one refresh of the open list. For costing.ts. */
export async function cost(order: Scenery) {
  const land = await openLand({ ...order, how: 'each' });
  const { level, state, scene, numbers } = land;
  if (!numbers) throw new Error('no numbers');
  // The first pictures make shaders and the like.
  for (let i = 0; i < 5; i++) land.next(STEP_MS);
  const { q, r } = level.map.roads[0]?.cells[4] ?? level.map.keep;
  const blows = Array.from({ length: 12 }, (_, id) => ({
    ...({ type: 'hit', kind: 'arrow', enemy: 'walker', player: 0, from: { q, r } } as const),
    ...{ id, at: { q: (q + (id % 4)) * UNIT, r: r * UNIT }, took: 10 + id, added: 0 },
    ...{ brokeIce: false, isBlunted: false, isDark: false, isFall: false },
  }));
  const draw = (at: number) => scene.draw(state, 1, at, undefined);
  const plain = timed(40, (i) => draw(2000 + i * 16));
  const told = timed(40, () => numbers.hear(blows, 'each', level.map, scene.onScreen));
  const counted = timed(40, (i) => {
    numbers.hear(blows, 'each', level.map, scene.onScreen);
    draw(3000 + i * 16);
  });
  land.close();

  const copy = copyFor('vi');
  const hud = createHud({ copy, calm: true, press: () => {}, point: () => {}, lost: () => {} });
  document.body.append(hud.element);
  hud.wear('milk');
  hud.dress({ ...(await readPieces(bytesOf(order.models))), monsters: {} });
  hud.resize({ width: 412, height: 763, insets: { top: 0, right: 0, bottom: 0, left: 0 }, measure: 1 });
  let now = 0;
  const figures = createFigures({ me: 0, copy, isHeld: () => false, clock: () => now });
  const seen: Seen = {
    ...{ lives: 20, gold: 900, wave: state.wave, waves: 10, phase: state.phase, speed: 1, hourOf: () => 'day' },
    ...{ coming: [], isStill: false, note: '', mapRatio: 0.8 },
    view: { isWhole: true, isNearest: false, hasHome: false, isSettled: true },
  };
  const from = hud.drawn;
  // Each half second of a wave: the list anew, its places, its picture. The steps between are not counted.
  const refreshes: number[] = [];
  for (let n = 0; n < 24; n++) {
    now += 500;
    for (let i = 0; i < 10; i++) step(level, state);
    const before = performance.now();
    figures.hear(state);
    hud.show(figures.with(playing(seen, copy), state, 'open', undefined));
    hud.draw(now);
    refreshes.push(performance.now() - before);
  }
  const drawn = hud.drawn - from;
  hud.dispose();
  return { plain, told, counted, refresh: middleOf(refreshes), drawn, asked: refreshes.length };
}

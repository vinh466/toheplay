// A full picture of a land, and what it costs: many towers of every kind and 150 enemies on its roads. For
// tools/measure.ts: it needs a browser.

import { standIns } from '../client/scene/pieces.ts';
import { toWorld } from '../client/scene/place.ts';
import { readPieces } from '../client/scene/reader.ts';
import { createRenderer, createScene } from '../client/scene/scene.ts';
import { ENEMIES, type EnemyKind, isShooterKind, TOWERS, type TowerKind } from '../content/units.ts';
import { type GameEvent, newGame, type State } from '../rules/game.ts';
import { type Hex, UNIT } from '../rules/hex.ts';
import type { Hour, Level, Season } from '../rules/level.ts';
import type { Cells } from '../sketch/draw.ts';
import { spots } from './bot.ts';
import { everyMonster } from './everyone.ts';
import { levelOn } from './lands.ts';

export interface Order {
  readonly map: Cells;
  readonly season: Season;
  readonly hour: Hour;
  readonly width: number;
  readonly height: number;
  readonly dots: number;
  readonly foes: number;
  readonly towers: number;
  /** The models' file, in base 64; without it, plain shapes. */
  readonly models: string | undefined;
  readonly picture: boolean;
  /** Where one looks: all of it, or the middle of the longest road with cells so wide. */
  readonly cell?: number;
  /** How many pictures to time; 1 for a look or a count. */
  readonly times: number;
}

export interface Cost {
  readonly calls: number;
  readonly triangles: number;
  /** When shadows are drawn again: a tower was built, or the screen turned. */
  readonly callsWithShadows: number;
  readonly trianglesWithShadows: number;
  /** Milliseconds of script for one picture, the middle of many. */
  readonly script: number;
  readonly slowest: number;
  readonly open: number;
  readonly picture: string | undefined;
}

/** A state such as no wave gives, but a large one may. */
export function full(level: Level, towers: number, foes: number): State {
  const state = newGame(level);
  state.phase = 'wave';
  // Every kind, whatever this level has; but lamps are for the night.
  const isDark = level.look.hours.some(({ hour }) => hour === 'night');
  const kinds = (Object.keys(TOWERS) as TowerKind[]).filter((kind) => isShooterKind(kind) || isDark);
  // Not one beside the other: from the best place on, every third.
  const free = spots(level.map);
  state.towers = free
    .filter((_, i) => i % Math.max(1, Math.min(3, Math.floor(free.length / towers))) === 0)
    .slice(0, towers)
    .map(({ q, r }, i) => {
      const kind = kinds[i % kinds.length] ?? 'arrow';
      const deepest = TOWERS[kind].length;
      return { q, r, kind, level: Math.floor(i / kinds.length) % deepest, player: 0, spent: 0, cooldown: 0 };
    });
  const enemies = Object.keys(ENEMIES) as EnemyKind[];
  const [{ q, r }] = state.towers as unknown as [Hex];
  const poison = { kind: 'poison', level: 0, player: 0, from: { q, r }, fired: 0, until: 99 } as const;
  state.foes = Array.from({ length: foes }, (_, id) => {
    const road = id % level.map.roads.length;
    const length = level.map.roads[road]?.length ?? 0;
    return {
      id,
      kind: enemies[id % enemies.length] ?? 'walker',
      road,
      maxHealth: 9,
      health: 3 + (id % 7),
      distance: Math.floor((length * (id + 1)) / (foes + 1)),
      moved: 0,
      slow: id % 5 === 0 ? 5 : 0,
      ...(id % 4 === 0 && { poison }),
    };
  });
  return state;
}

export async function picture(order: Order): Promise<Cost> {
  const { season, hour, width, height, models } = order;
  const level = levelOn(order.map, { season, hours: [{ from: 0, hour }] });
  const bytes = models && Uint8Array.from(atob(models), (c) => c.charCodeAt(0)).buffer;
  const pieces = bytes ? { ...(await readPieces(bytes)), monsters: await everyMonster() } : standIns();
  Object.defineProperty(window, 'devicePixelRatio', { value: order.dots, configurable: true });
  const renderer = createRenderer();
  renderer.info.autoReset = false;
  const began = performance.now();
  const scene = createScene(renderer, { map: level.map, season, pieces, onSky: () => {} });
  const open = performance.now() - began;
  scene.setHour(hour);
  if (hour === 'night') await scene.loadLight();
  await scene.loadForms();
  scene.resize(width, height);
  if (order.cell) {
    const [longest] = level.map.roads.toSorted((a, b) => b.length - a.length);
    const { q = 0, r = 0 } = longest?.cells[Math.floor(longest.cells.length / 2)] ?? {};
    scene.view.set({ ...toWorld(q, r), cell: order.cell });
  }
  const state = full(level, order.towers, order.foes);
  const draw = (now: number) => {
    renderer.info.reset();
    scene.draw(state, 0.5, now, undefined);
    return { calls: renderer.info.render.calls, triangles: renderer.info.render.triangles };
  };
  // In the thick of it: every tower has just fired and hit.
  const events = state.towers.flatMap(({ q, r, kind }): GameEvent[] => {
    const at = { q: q * UNIT, r: r * UNIT };
    if (!isShooterKind(kind)) return [];
    return [
      { type: 'shot', kind, from: { q, r } },
      { type: 'landed', kind, at, splash: TOWERS[kind][0]?.splash ?? 0 },
    ];
  });
  scene.show(events, 40);
  const first = draw(50);
  const picture = order.picture ? renderer.domElement.toDataURL('image/png') : undefined;
  const usual = draw(100);
  const times = Array.from({ length: order.times }, (_, i) => {
    const from = performance.now();
    draw(150 + i * 50);
    return performance.now() - from;
  }).sort((a, b) => a - b);
  scene.dispose();
  renderer.dispose();
  return {
    ...usual,
    callsWithShadows: first.calls,
    trianglesWithShadows: first.triangles,
    script: times[Math.floor(times.length / 2)] ?? 0,
    slowest: times.at(-1) ?? 0,
    open,
    picture,
  };
}

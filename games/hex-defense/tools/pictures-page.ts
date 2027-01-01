// A moment of a game, drawn by the game's own scene without its HUD: for pictures.ts and look.ts, in a browser.
import { readPieces } from '../client/scene/reader.ts';
import { createRenderer, createScene } from '../client/scene/scene.ts';
import type { FormId } from '../content/forms.ts';
import { LEVELS } from '../content/levels.ts';
import type { TowerKind } from '../content/units.ts';
import { command, newGame, step } from '../rules/game.ts';
import type { Hour, Level, Wave } from '../rules/level.ts';
import { everyMonster } from '../test/everyone.ts';

/** So many of the last steps are drawn, for a picture begins with towers that look nowhere. */
const DRAWN = 24;

export interface Moment {
  readonly level: string;
  /** Counted from 1. */
  readonly wave: number;
  /** How many steps they walk unharmed, so that there is a crowd, and how many the towers then fire. */
  readonly walk: number;
  readonly fire: number;
  /** Where each stands: its cell, its kind, its level from 1, and its last form. */
  readonly towers: readonly (readonly [q: number, r: number, kind: TowerKind, level: number, form?: FormId])[];
  readonly width: number;
  readonly height: number;
  /** What is in the middle, on the ground, and how wide a cell is. */
  readonly x: number;
  readonly z: number;
  readonly cell: number;
  /** Night, if nothing is said. */
  readonly hour?: Hour;
  /** Who comes in place of the level's own wave. */
  readonly comes?: Wave;
  /** Without what a small picture loses. */
  readonly isExact?: boolean;
}

/** The picture, in base 64, and its kind. */
export async function paint(moment: Moment, models: string): Promise<string> {
  const found = LEVELS.find(({ id }) => id === moment.level);
  if (!found) throw new Error(`no level ${moment.level}`);
  const { comes } = moment;
  const level: Level = comes ? { ...found, waves: found.waves.map(() => comes) } : found;
  const { width, height, x, z, cell } = moment;
  const land = await readPieces(Uint8Array.from(atob(models), (letter) => letter.charCodeAt(0)).buffer);
  const pieces = { ...land, monsters: await everyMonster() };
  const state = newGame(level);
  state.wave = moment.wave - 1;
  // Nobody falls out of the picture, and the keep stands.
  state.lives = 1000;
  const renderer = createRenderer();
  const scene = createScene(renderer, { map: level.map, season: level.look.season, pieces, onSky: () => {} });
  scene.setHour(moment.hour ?? 'night');
  await Promise.all([scene.loadLight(), scene.loadForms()]);
  scene.resize(width, height);
  scene.view.set({ x, z, cell });
  if (!command(level, state, { type: 'wave', player: 0 })) throw new Error('no wave');
  for (let i = 0; i < moment.walk; i++) step(level, state);
  state.towers = moment.towers.map(([q, r, kind, high, form], i) => ({
    ...{ q, r, kind, level: high - 1, player: 0, spent: 0, cooldown: i % 7 },
    ...(form && { form }),
  }));
  /** As the page's own clock: twenty steps are a second. */
  const LONG = 50;
  let now = 1000;
  for (let i = 0; i < moment.fire; i++) {
    const events = step(level, state);
    now += LONG;
    scene.show(events, now);
    // Towers turn and effects grow from picture to picture.
    if (i >= moment.fire - DRAWN) scene.draw(state, 0, now, undefined);
  }
  // A bar over each head says how hurt it is; that is for who plays.
  for (const foe of state.foes) foe.health = foe.maxHealth;
  scene.draw(state, 0.5, now + LONG / 2, undefined);
  const picture = renderer.domElement.toDataURL(moment.isExact ? 'image/png' : 'image/webp', 0.86);
  return picture.split(',')[1] as string;
}

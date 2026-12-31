// Opens one of two levels, plays and draws it, and leaves it, again and again on one renderer, and counts what stays on
// the graphics card; then the same with what draws the HUD. For engines.ts: it needs a browser. The count is taken at
// WebGL itself, of what was made less what was deleted, so it also sees what Three.js forgot.

import { WebGLRenderer } from 'three';
import { actionsOf } from '../client/hud/actions.ts';
import { FAMILY } from '../client/hud/brush.ts';
import { around, facts, type Looking } from '../client/hud/chosen.ts';
import { createFigures } from '../client/hud/figures.ts';
import { createMotion } from '../client/hud/motion.ts';
import { createPainter } from '../client/hud/paint.ts';
import { SKINS } from '../client/hud/skins.ts';
import { pause, playing, type Seen } from '../client/hud/what.ts';
import { stand } from '../client/hud/where.ts';
import { createPlay } from '../client/play.ts';
import { NO_ROOM } from '../client/scene/camera.ts';
import { createNumbers } from '../client/scene/numbers.ts';
import { readPieces } from '../client/scene/reader.ts';
import { createRenderer } from '../client/scene/scene.ts';
import { createSettings } from '../client/settings/store.ts';
import { copyFor } from '../client/ui/copy.ts';
import { FIRST_LEVEL as LEVEL } from '../content/levels.ts';
import { command, newGame } from '../rules/game.ts';
import { createTrials } from '../rules/trial.ts';
import type { Cells } from '../sketch/draw.ts';
import { inTheThick, spots } from './bot.ts';
import { everyMonster } from './everyone.ts';
import { levelOn } from './lands.ts';
import valley from './sketches/thung-lung.json' with { type: 'json' };

const OTHER = levelOn(valley.play as unknown as Cells);

const COUNTED = ['Buffer', 'Texture', 'Framebuffer', 'Renderbuffer', 'Program', 'Shader', 'VertexArray'] as const;
type Held = Record<(typeof COUNTED)[number], number>;

/** Counts from now on. */
function count(gl: object): Held {
  const held = Object.fromEntries(COUNTED.map((name) => [name, 0])) as Held;
  const calls = gl as Record<string, (...args: unknown[]) => unknown>;
  for (const name of COUNTED) {
    const make = calls[`create${name}`]?.bind(gl);
    const remove = calls[`delete${name}`]?.bind(gl);
    if (!make || !remove) throw new Error(`no create${name}`);
    const living = new Set<unknown>();
    calls[`create${name}`] = (...args) => {
      const made = make(...args);
      living.add(made);
      held[name] = living.size;
      return made;
    };
    calls[`delete${name}`] = (it) => {
      living.delete(it);
      held[name] = living.size;
      return remove(it);
    };
  }
  return held;
}

/** What listens on the page itself, which outlives a level. Counts from now on. */
function listenersOnPage(): { readonly count: number; stop(): void } {
  const targets = [document, window];
  let count = 0;
  const own = targets.map((target) => [target, target.addEventListener, target.removeEventListener] as const);
  for (const [target, add, remove] of own) {
    target.addEventListener = (...args: Parameters<typeof add>) => {
      count += 1;
      add.apply(target, args);
    };
    target.removeEventListener = (...args: Parameters<typeof remove>) => {
      count -= 1;
      remove.apply(target, args);
    };
  }
  return {
    get count() {
      return count;
    },
    stop() {
      for (const [target, add, remove] of own)
        Object.assign(target, { addEventListener: add, removeEventListener: remove });
    },
  };
}

export interface Leaving {
  /** Listeners on the page that were left behind. */
  readonly listeners?: number;
  /** What the card holds after each time a level was left. */
  readonly left: readonly Held[];
  /** What it held while the last one was open. */
  readonly open: Held;
  /** What the shaders that stay were made for. */
  readonly shaders: readonly string[];
}

const shadersOf = (renderer: WebGLRenderer) =>
  (renderer.info.programs ?? []).map((program) => (program as unknown as { type: string }).type);

const bytesOf = (models: string) => Uint8Array.from(atob(models), (letter) => letter.charCodeAt(0)).buffer;

/** `models`: the file of the pack's pieces, in base 64. */
export async function openAndLeave(times: number, models: string): Promise<Leaving> {
  const renderer = createRenderer();
  const held = count(renderer.getContext());
  const bytes = bytesOf(models);
  const left: Held[] = [];
  let open = { ...held };
  const levels = [LEVEL, OTHER];
  const settings = createSettings({ all: {}, maps: {} }, LEVEL.id, 'touch');
  const listening = listenersOnPage();
  for (let i = 0; i < times; i++) {
    const level = levels[i % levels.length] ?? LEVEL;
    const pieces = { ...(await readPieces(bytes.slice(0))), monsters: await everyMonster() };
    const state = newGame(level);
    state.gold = [100_000];
    const [free, ...cells] = spots(level.map);
    for (const [n, { q, r }] of cells.slice(0, 9).entries()) {
      const kind = level.towers[n % level.towers.length];
      if (kind) command(level, state, { type: 'build', player: 0, q, r, kind });
    }
    command(level, state, { type: 'wave', player: 0 });
    const play = createPlay({
      ...{ renderer, level, me: 0, state, pieces, calm: false, copy: copyFor('vi') },
      settings,
      hud: { boxOf: () => undefined, focus: () => false, glide: () => ({ x: 0, y: 0 }) },
      ...{ all: () => [], isOnLand: () => true, isAwake: () => true },
      ...{ give: () => {}, say: () => {}, ring: () => {}, changed: () => {} },
    });
    const { acting } = play;
    // It lies over the scene, and over the next one when the models come: whoever made it gives it back.
    const numbers = createNumbers({ family: FAMILY, calm: false });
    play.scene.lay(numbers);
    play.fit(360, 520, NO_ROOM, 1);
    acting.choose(free);
    acting.act(`act-${level.towers[0]}`, false);
    for (let now = 50; now <= 8000; now += 50) {
      play.advance(now, 50, 1, (events) => numbers.hear(events, 'each', level.map, play.scene.onScreen));
      // The models of a weak network come in the middle of a wave.
      if (now === 2500) {
        play.dress(pieces);
        play.scene.lay(numbers);
      }
      if (now === 4000) {
        play.scene.setHour('night', now);
        await play.scene.loadLight();
      }
      // A few pictures are enough: with towers and enemies, shots and bursts, a chosen cell, and the hour turning.
      if (now % 1000 === 0) play.draw(now);
    }
    // The far shapes go to the card only when they are seen.
    play.scene.setQuality('simple');
    play.fit(360, 520, NO_ROOM, 1);
    play.draw(8050, true);
    open = { ...held };
    play.dispose();
    numbers.dispose();
    left.push({ ...held });
  }
  listening.stop();
  const shaders = shadersOf(renderer);
  renderer.dispose();
  return { left, open, shaders, listeners: listening.count };
}

/** The HUD with everyone who comes in its portraits, then the pause over it, then a chosen tower and all about it. */
export async function openAndLeaveHud(times: number, models: string): Promise<Leaving> {
  const pieces = { ...(await readPieces(bytesOf(models))), monsters: await everyMonster() };
  const renderer = new WebGLRenderer({ alpha: true });
  renderer.setSize(360, 640, false);
  const held = count(renderer.getContext());
  const copy = copyFor('vi');
  const seen: Seen = {
    ...({
      lives: 20,
      gold: 99,
      wave: 0,
      waves: 30,
      phase: 'ready',
      speed: 1,
      isStill: false,
      note: copy.pickCell,
    } as const),
    hourOf: () => 'day',
    coming: (['walker', 'runner', 'brute', 'shell'] as const).map((enemy) => ({ enemy, count: 9 })),
    view: { isWhole: false, isNearest: false, hasHome: true, isSettled: true },
    mapRatio: 1,
  };
  const lists = [playing(seen, copy), pause({ wave: 3, waves: 30, isMuted: true, isSure: false }, copy)];
  const [cell] = spots(LEVEL.map);
  if (!cell) throw new Error('no cell');
  const state = newGame(LEVEL);
  const looking = (): Looking => ({
    ...{ level: LEVEL, state, cell, actions: actionsOf(LEVEL, state, 0, cell, copy), trials: createTrials(LEVEL) },
    ...{ at: undefined, isReady: false, isPointed: false, says: 'worth' },
  });
  const chosen = [around(looking(), copy)];
  command(LEVEL, state, { type: 'build', player: 0, q: cell.q, r: cell.r, kind: 'arrow' });
  chosen.push(around(looking(), copy), facts(looking(), copy));
  const near = { block: { x: 180, top: 300, low: 380, half: 30 }, way: 'updown' } as const;
  lists.push(...chosen.map((list) => [...playing(seen, copy), ...list]));
  // The meter, and its list with a picture of each tower.
  const thick = inTheThick(LEVEL, 6, 3, 200);
  const figures = createFigures({ me: 0, copy, isHeld: () => false });
  lists.push([...figures.with(playing({ ...seen, wave: 3, phase: 'wave' }, copy), thick, 'open', undefined)]);
  const insets = { top: 0, right: 0, bottom: 0, left: 0 };
  const glass = { width: 360, height: 640, insets, measure: 1 };
  const left: Held[] = [];
  let open = { ...held };
  for (let i = 0; i < times; i++) {
    const painter = createPainter(renderer, createMotion(false), copy);
    painter.wear(SKINS.milk);
    // Better models come once, and towers are on the buttons.
    painter.dress(pieces);
    for (const [n, list] of lists.entries()) {
      painter.show(stand(list, { glass, widthOf: painter.widthOf, copy, pages: new Map(), near }));
      for (let now = 0; now < 200; now += 50)
        painter.draw(n * 1000 + now, 360, 640, 1, () => ({ isDown: false, isOver: false, isHeld: true }));
    }
    open = { ...held };
    painter.dispose();
    left.push({ ...held });
  }
  const shaders = shadersOf(renderer);
  renderer.dispose();
  return { left, open, shaders };
}

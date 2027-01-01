// What the last forms and poison do on the road, as it is seen: shots on the way, the fire they leave, snow about a tower,
// the ice of who stands still and of who breaks easily, and the bubbles of who is poisoned; and a golden crown over each
// tower that may take a form. It comes with their looks (forms.ts), so a game without them never loads it. All of it goes
// by the steps of the game, so a pause holds it.
import { BoxGeometry, type BufferGeometry, Color, type Material, MathUtils, SphereGeometry } from 'three';
import { type FormId, formOf } from '../../content/forms.ts';
import { canTake, type Fire, type Foe, type Shot, type State, standsStill } from '../../rules/game.ts';
import { type Hex, sameHex, UNIT } from '../../rules/hex.ts';
import type { GameMap } from '../../rules/map.ts';
import { formsFor } from '../../rules/options.ts';
import type { Eye } from './actors.ts';
import type { Crowd } from './crowd.ts';
import { createFilm, type FilmOf } from './film.ts';
import type { ShotLook } from './look.ts';
import { TOWER_LOOKS } from './looks.ts';
import { SQRT3, surfaceAt, toHex, toWorld } from './place.ts';
import { ball, builder, chance, cone, cylinder } from './shapes.ts';

const WHITE = new Color('#ffffff');
const SNOW = new Color('#eefaff');
const EMBER = new Color('#ff8b3d');
const GOLD = new Color('#ffc65c');
/** Of each, the most in one picture; past it the rest is left out. */
const MOST = { flames: 320, flakes: 160, darts: 260, balls: 120, crowns: 60, bubbles: 240 } as const;
/** How many flames one fire has, and in how many steps it comes up and dies down. */
const [FLAMES, COMES, GOES] = [11, 5, 14] as const;
/** How many flakes are about a tower that chills all around. */
const FLAKES = 26;
/** How many bubbles come out of one who is poisoned, and how many steps one is seen. */
const [BUBBLES, RISES] = [3, 26] as const;
/** From one of many to the next, so that they never stand in rows. */
const GOLDEN = 2.4;

/** One fire on the ground, 1 high: tongues that part, bright all through, or they would pass for trees in autumn. */
function flame(): BufferGeometry {
  const to = builder();
  for (const [turn, out, thick, high] of [
    [0, 0, 0.2, 1],
    [0.6, 0.2, 0.14, 0.62],
    [2.7, 0.2, 0.14, 0.7],
    [4.7, 0.22, 0.13, 0.52],
  ] as const) {
    const [x, z] = [Math.sin(turn) * out, Math.cos(turn) * out];
    const lean = [z * 0.9, 0, -x * 0.9] as const;
    to.add(cone(thick, high, 5), 'runner', { x, y: high * 0.46, z, turn: lean, glow: 'lantern' });
    to.add(cone(thick * 0.55, high * 0.6, 4), 'petal2', { x, y: high * 0.28, z: z + 0.1, turn: lean, glow: 'lantern' });
  }
  return to.build();
}

/** Ice that holds one of radius 1 fast: walls on all sides but before the face, and frost on the ground. */
function block(): BufferGeometry {
  const to = builder();
  to.add(cylinder(1.35, 1.5, 0.12, 9), 'white', { y: 0.07, glow: 'frostLit' });
  for (const [turn, out, thick, high] of [
    [0.55, 1.05, 0.34, 0.95],
    [1.3, 1, 0.42, 1.9],
    [2.1, 0.95, 0.5, 2.7],
    [3.1, 0.92, 0.54, 3.1],
    [4.1, 0.95, 0.5, 2.6],
    [4.95, 1, 0.42, 2],
    [5.75, 1.05, 0.34, 0.85],
  ] as const) {
    const [x, z] = [Math.sin(turn) * out, Math.cos(turn) * out];
    const lean = [-z * 0.12, turn, x * 0.12] as const;
    to.add(cylinder(thick * 0.85, thick, high * 0.7, 5), 'ice', { x, y: high * 0.35, z, turn: lean, glow: 'frost' });
    const tip = { x: x * 0.94, y: high * 0.85, z: z * 0.94 };
    to.add(cone(thick * 0.85, high * 0.3, 5), 'ice', { ...tip, turn: lean, glow: 'frost' });
  }
  return to.build();
}

/** Ice that is about to break: thin and white, and it stands out on all sides. */
function shards(): BufferGeometry {
  const to = builder();
  for (let i = 0; i < 9; i++) {
    const turn = 0.35 + (i / 9) * 2 * Math.PI;
    const high = 1.1 + (i % 3) * 0.35;
    const [x, z] = [Math.sin(turn), Math.cos(turn)];
    const [paint, glow] = i % 2 ? (['ice', 'frost'] as const) : (['white', 'frostLit'] as const);
    const lean = [Math.atan2(z * 0.8, 0.6), 0, -Math.asin(x * 0.8)] as const;
    to.add(cone(0.17, high, 4), paint, { x: x * 1.05, y: 0.62, z: z * 1.05, turn: lean, glow });
  }
  return to.build();
}

/** Round and full of light, with a glint, so that it is a bubble and no leaf. */
function bubble(): BufferGeometry {
  const to = builder();
  to.add(ball(1, 9), 'blade', { glow: 'venom' });
  to.add(ball(0.3, 6), 'white', { x: -0.38, y: 0.62, z: 0.62, glow: 'eye' });
  return to.build();
}

/** The sign of the button that opens its last forms, in gold. */
function crown(): BufferGeometry {
  const to = builder();
  to.add(cylinder(0.27, 0.24, 0.13, 10), 'gold', { y: 0.07, glow: 'lit' });
  for (let i = 0; i < 5; i++) {
    const turn = (i / 5) * 2 * Math.PI;
    const [x, z] = [Math.sin(turn) * 0.23, Math.cos(turn) * 0.23];
    to.add(cone(0.1, 0.28, 4), 'gold', { x, y: 0.24, z, turn: [z * 0.7, 0, -x * 0.7], glow: 'lit' });
    to.add(new SphereGeometry(0.045, 6, 4), 'gold', { x: x * 1.22, y: 0.4, z: z * 1.22, glow: 'lantern' });
  }
  return to.build();
}

export interface Workshop extends FilmOf {
  readonly map: GameMap;
  readonly stone: Material;
  readonly flat: Material;
  readonly crowdOf: (shape: BufferGeometry, material: Material, most: number, poses?: boolean) => Crowd;
  /** Where a point in the rules' fixed point is, on the ground there. */
  readonly at: (point: Hex) => { readonly x: number; readonly y: number; readonly z: number };
  /** A colour at a part of its power, as strong as the lamps burn now. */
  readonly dim: (colour: Color, power: number) => Color;
  /** How many enemies there can be. */
  readonly most: number;
  /** Nothing flickers or drifts. */
  readonly calm: boolean;
  readonly shotOf: (form: FormId) => ShotLook;
}
/** The crowds of light, and those of health, which are everybody's. */
type Lights = Readonly<Record<'pools' | 'halos' | 'bars', Crowd>>;
type Sees = Eye['sees'];

export type Workings = ReturnType<typeof createWorkings>;

export function createWorkings({ stone, flat, at, dim, most, shotOf, ...more }: Workshop) {
  const { map, crowdOf, calm } = more;
  const flames = crowdOf(flame(), stone, MOST.flames);
  const blocks = crowdOf(block(), stone, most);
  const spikes = crowdOf(shards(), stone, most);
  const flakes = crowdOf(new SphereGeometry(0.07, 6, 4), flat, MOST.flakes);
  const darts = crowdOf(new BoxGeometry(0.05, 0.05, 0.55), flat, MOST.darts);
  const balls = crowdOf(new SphereGeometry(0.13, 8, 6), flat, MOST.balls);
  const crowns = crowdOf(crown(), stone, MOST.crowns);
  const bubbles = crowdOf(bubble(), stone, MOST.bubbles);
  /** The ground at a place that may be beside the road, or off the land. */
  const groundAt = (x: number, z: number) => surfaceAt(map, toHex(x, z));

  function drawFire(fire: Fire, time: number, { pools }: Lights): void {
    const { splash, fire: burns } = formOf(fire.form);
    const { x, y, z } = at(fire.at);
    const left = fire.until - time;
    const strong = MathUtils.clamp(Math.min(((burns?.lasts ?? 0) - left + 1) / COMES, left / GOES), 0.15, 1);
    const wide = (splash / UNIT) * SQRT3;
    for (let i = 0; i < FLAMES; i++) {
      const [turn, far] = [i * GOLDEN + chance(fire.fired, i), wide * 0.86 * Math.sqrt((i + 0.35) / FLAMES)];
      const [atX, atZ] = [x + Math.sin(turn) * far, z + Math.cos(turn) * far];
      const beat = calm ? 1 : 1 + 0.24 * Math.sin(time * 0.75 + i * 1.9);
      const size = (1.15 - (0.45 * far) / wide) * strong;
      flames.add(atX, groundAt(atX, atZ), atZ, WHITE, 0.95 * size, 0.85 * size * beat, i * 1.3);
    }
    pools.add(x, y + 0.05, z, dim(EMBER, 0.6 * strong), wide * 2.7);
  }

  /** Snow drifts about a tower as far as it chills, while there is anybody to be chilled. */
  function drawSnow({ foes, towers }: State, time: number, sees: Sees): void {
    for (const { q, r, form } of towers) {
      if (!form || !formOf(form).isAround) continue;
      const reach = (formOf(form).splash / UNIT) * SQRT3;
      const { x, z } = toWorld(q, r);
      const isNear = ({ distance, road }: Foe) => {
        const cells = map.roads[road]?.cells ?? [];
        const cell = cells[Math.min(cells.length - 1, Math.round(distance / UNIT))];
        const place = cell && toWorld(cell.q, cell.r);
        return place !== undefined && Math.hypot(place.x - x, place.z - z) < reach + 0.5;
      };
      if (!sees(x, z) || !foes.some(isNear)) continue;
      for (let i = 0; i < FLAKES; i++) {
        const far = reach * (0.32 + 0.66 * Math.sqrt((i + 0.5) / FLAKES));
        // The nearer, the faster, as in a whirl.
        const turn = i * GOLDEN + (calm ? 0 : (time * 0.09) / (0.4 + far / reach));
        const [atX, atZ] = [x + Math.sin(turn) * far, z + Math.cos(turn) * far];
        const rise = 0.35 + 0.3 * chance(i, 3) + (calm ? 0 : 0.18 * Math.sin(time * 0.16 + i));
        flakes.add(atX, groundAt(atX, atZ) + rise, atZ, SNOW, 0.8 + 0.7 * chance(i, 5));
      }
    }
  }

  /** One sees which tower may take its last form without touching each. It hangs still between two waves, as all does. */
  function drawReady(state: State, time: number, { liftOf, sees, without }: Eye, { halos }: Lights): void {
    if (state.phase === 'won' || state.phase === 'lost') return;
    for (const tower of state.towers) {
      const { q, r, kind, level } = tower;
      const { x, z } = toWorld(q, r);
      // Not over the one that shows what it would become.
      if (!sees(x, z) || (without && sameHex(tower, without))) continue;
      if (!formsFor(kind, state.options).some((form) => canTake(state, tower, form))) continue;
      const sway = calm ? 0 : Math.sin(time * 0.14 + q + r);
      const y = surfaceAt(map, tower) + liftOf(tower) + (TOWER_LOOKS[kind].forms[level]?.top ?? 0) + 0.32 + 0.05 * sway;
      crowns.add(x, y, z, WHITE, 1, 1, 0.3 + 0.4 * sway);
      halos.add(x, y + 0.2, z, dim(GOLD, 0.32), 1.5);
    }
  }

  function drawShot(shot: Shot, form: FormId, step: number, { halos }: Lights): void {
    const { shape, size, colour, from: muzzle, arc, halo, burst } = shotOf(form);
    if (size === 0) return;
    const { line, targets = 1 } = formOf(form);
    const from = toWorld(shot.from.q, shot.from.r);
    const aimed = at(shot.at);
    // One that runs on through them is seen to do so.
    const far = Math.hypot(aimed.x - from.x, aimed.z - from.z) || 1;
    const on = line ? ((line / UNIT) * SQRT3) / far : 1;
    const [toX, toZ] = [from.x + (aimed.x - from.x) * on, from.z + (aimed.z - from.z) * on];
    const start = surfaceAt(map, shot.from) + muzzle;
    const flown = (step - shot.fired) / (shot.lands - shot.fired);
    const turn = shape === 'bolt' ? Math.atan2(toX - from.x, toZ - from.z) : 0;
    // Those of a volley come one behind the other, and a little to its sides.
    const count = targets > 1 ? 3 : 1;
    for (let i = 0; i < count; i++) {
      const t = MathUtils.clamp(flown - i * 0.16, 0, 1);
      const aside = (i - (count - 1) / 2) * 0.16;
      const x = MathUtils.lerp(from.x, toX, t) + Math.cos(turn) * aside;
      const z = MathUtils.lerp(from.z, toZ, t) - Math.sin(turn) * aside;
      // It is down where it meets the first of them, and stays so.
      const y = MathUtils.lerp(start, aimed.y + 0.4, Math.min(1, t * on)) + Math.sin(Math.PI * t) * arc;
      (shape === 'bolt' ? darts : balls).add(x, y, z, colour, size, size, turn);
      halos.add(x, y, z, dim(burst, 0.5), halo);
    }
  }

  /** They come out of its back, now at one side and now at the other, and are gone over its head: its face stays free. */
  function drawBubbles({ id }: Foe, x: number, y: number, z: number, size: number, time: number): void {
    for (let i = 0; i < BUBBLES; i++) {
      const rounds = (calm ? 0 : time / RISES) + i / BUBBLES + id * 0.37;
      const up = rounds - Math.floor(rounds);
      const side = Math.sin((Math.floor(rounds) * BUBBLES + i + id) * GOLDEN);
      const large = 0.15 * Math.min(1, up * 4, (1 - up) * 9);
      const wide = side * (0.25 + 0.62 * size) + 0.06 * Math.sin(up * 9 + i);
      bubbles.add(x + wide, y + size * (1 + up * 1.5), z - size * 0.55, WHITE, large);
    }
  }

  /** What one wears who is poisoned or slowed. Whether it is another ice than the frost of every day. */
  function wear(foe: Foe, x: number, y: number, z: number, size: number, turn: number, time: number): boolean {
    if (foe.poison) drawBubbles(foe, x, y, z, size, time);
    if (foe.slow === 0) return false;
    const isStill = standsStill(foe);
    if (isStill) blocks.add(x, y, z, WHITE, size, size, turn);
    if (foe.brittle) spikes.add(x, y, z, WHITE, size, size, turn);
    return isStill || foe.brittle !== undefined;
  }

  /** All that flies, burns and drifts in a state: of the game, or of a film. */
  function drawWork(state: State, time: number, sees: Sees, lights: Lights): void {
    for (const fire of state.fires ?? []) drawFire(fire, time, lights);
    drawSnow(state, time, sees);
    for (const shot of state.shots) if (shot.form) drawShot(shot, shot.form, time, lights);
  }

  const film = createFilm({ ...more, wear });
  return {
    draw(state: State, between: number, now: number, eye: Eye, lights: Lights): void {
      const time = state.step - 1 + between;
      drawWork(state, time, eye.sees, lights);
      drawReady(state, time, eye, lights);
      film.run(eye.film, now);
      if (!eye.film) return;
      film.draw(eye.head, lights.bars);
      drawWork(eye.film.state, eye.film.state.step - 1 + film.between, eye.sees, lights);
    },
    wear,
    get busy() {
      return film.busy;
    },
  };
}

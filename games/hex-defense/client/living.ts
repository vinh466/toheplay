// The title lives: its view drifts, clouds pass over the land, and the day goes by, from the hour of its level through a
// night with lamps to a fresh morning, after each night in another season. It comes after the first picture, in a file of
// its own, and never to who wants no motion. What drifts and falls the page moves by itself; the land is drawn anew only
// while its light turns, for most of the day costs nothing then.
import { Color, type DataTexture, Mesh, type WebGLRenderer } from 'three';
import type { Hour, Season } from '../rules/level.ts';
import { CLOUD, cloudOf, createCloudPicture, type Dye, dyeOf, paintCloud } from './cloud.ts';
import type { Play } from './play.ts';
import { blend as blendLight, freshLight, LIGHTS, type Light } from './scene/hours.ts';
import { burning, haloOf, haloShape, lanternsOf } from './scene/isle.ts';
import { createPalette, type Dress } from './scene/paints.ts';
import { surfaceAt, toWorld } from './scene/place.ts';
import type { LevelScene } from './scene/scene.ts';
import { chance } from './scene/shapes.ts';
import { type Warming, warm } from './scene/warm.ts';
import { el } from './ui/dom.ts';

export interface Living {
  /** What passes over the land and falls on it; it lies under the HUD. */
  readonly element: HTMLElement;
  /** What its light is like now, while it lives. */
  readonly hour: Hour | undefined;
  /** The title is on the glass, or is no longer. `isAtOnce`: something else lies over it, so nobody sees it go, also if
   * it was going softly already. */
  begin(): void;
  leave(isAtOnce: boolean): void;
  /** Lets so many milliseconds pass. True: the land must be drawn anew. */
  step(elapsed: number): boolean;
}
export interface LivingOf {
  readonly renderer: WebGLRenderer;
  /** What holds the picture of the land. */
  readonly ground: HTMLElement;
  play(): Pick<Play, 'level' | 'state' | 'scene' | 'hour'>;
}

/** No more than thirty pictures a second, whatever the glass can do, and half as many while the light turns: its steps
 * are too small to be seen. */
const PICTURE_MS = 32;
const LIGHT_S = 0.066;
/** A long wait is not made up for. */
const MOST_MS = 100;

/** The hours of this day. The morning is only here: no wave comes in it. */
export type Look = Hour | 'morning';
/** How long each stays, and then turns into the next, in seconds: a minute and a half in all. */
const DAY = [
  { look: 'day', stays: 18, turns: 10 },
  // It is short, for the best picture is the night.
  { look: 'dusk', stays: 4, turns: 10 },
  { look: 'night', stays: 22, turns: 9 },
  { look: 'morning', stays: 9, turns: 8 },
] as const satisfies readonly { readonly look: Look; readonly stays: number; readonly turns: number }[];
const DAY_S = DAY.reduce((sum, { stays, turns }) => sum + stays + turns, 0);
/** A night ends in the next season of the year. Spring is only here: no level has it. */
export type Dressed = Season | 'spring';
/** Each of its four with all that levels have of it; who comes to it from another finds the first. */
const AUTUMNS: readonly Dressed[] = ['autumn', 'early-autumn', 'harvest', 'late-autumn'];
const YEAR: readonly (readonly Dressed[])[] = [['green'], AUTUMNS, ['snow'], ['spring']];
/** Young grass, and here and there a tree in blossom. */
const SPRING: Dress = {
  32: ['#8ed470', '#5f5862'],
  33: ['#82ca6b', '#5a545f'],
  34: ['#9cde7a', '#655c66'],
  35: ['#78c169', '#56515c'],
  36: ['#4db876', '#1f6a5c'],
  37: ['#f4b3c4', '#a8627f'],
  38: ['#5cc47e', '#257460'],
};
/** The land changes its dress in the dark: so long after nightfall, and so slowly. */
const DRESS = { after: 6, takes: 10 } as const;

export interface Moment {
  readonly look: Look;
  readonly next: Look;
  /** How far the one has become the other, from 0 to 1. */
  readonly turned: number;
  readonly season: Dressed;
  readonly nextSeason: Dressed;
  readonly dressed: number;
}
const smooth = (share: number) => {
  const held = Math.min(1, Math.max(0, share));
  return held * held * (3 - 2 * held);
};

/** The moment so many seconds after one came to the title of a level with this hour and this season. */
export function momentAt(seconds: number, first: Hour, own: Season): Moment {
  const start = DAY.findIndex(({ look }) => look === first);
  const before = DAY.slice(0, start).reduce((sum, { stays, turns }) => sum + stays + turns, 0);
  const nights = Math.floor((before + seconds) / DAY_S);
  const begun = YEAR.findIndex((all) => all.includes(own));
  const seasonAfter = (count: number) =>
    count === 0 ? own : ((YEAR[(begun + count) % YEAR.length] as readonly Dressed[])[0] as Dressed);
  let left = (before + seconds) % DAY_S;
  const at = DAY.findIndex(({ stays, turns }) => {
    if (left < stays + turns) return true;
    left -= stays + turns;
    return false;
  });
  const { look, stays, turns } = DAY[at] ?? DAY[0];
  const { look: next } = DAY[(at + 1) % DAY.length] ?? DAY[0];
  const isAfter = look === 'morning';
  return {
    ...{ look, next, turned: smooth((left - stays) / turns) },
    season: seasonAfter(nights + (isAfter ? 1 : 0)),
    nextSeason: seasonAfter(nights + 1),
    dressed: look === 'night' ? smooth((left - DRESS.after) / DRESS.takes) : isAfter ? 1 : 0,
  };
}

/** After rain: a clear white light, so that greens are green, and a light sea. */
const MORNING: Light = {
  sky: new Color('#2a86a2'),
  shallow: new Color('#8fe2da'),
  foam: new Color('#fbfffc'),
  sun: new Color('#fff4dc'),
  above: new Color('#dcecff'),
  below: new Color('#8f86a0'),
  ...{ sunPower: 2.95, fillPower: 1.45, lamps: 0.2, dark: 0 },
};
const LOOKS: Readonly<Record<Look, Light>> = { ...LIGHTS, morning: MORNING };

/** The clouds that pass: how large each is, how high up the glass, how long it takes across, and where it begins. */
const CLOUDS = [
  { seed: 23, size: 74, y: -8, long: 96, from: 0.02 },
  { seed: 5, size: 58, y: 34, long: 74, from: 0.62 },
  { seed: 61, size: 66, y: 62, long: 118, from: 0.32 },
] as const;
/** Where they are lit, where they are not, and how much of them one sees. By night they are only a breath. */
const CLOUDS_AT: Readonly<Record<Look, readonly [light: Dye, fold: Dye, share: number]>> = {
  day: [dyeOf('#ffffff'), dyeOf('#a9cbdc'), 0.62],
  dusk: [dyeOf('#ffe0d0'), dyeOf('#9585b4'), 0.5],
  night: [dyeOf('#8ea5d2'), dyeOf('#3b4e78'), 0.26],
  morning: [dyeOf('#fffdf6'), dyeOf('#c0dee8'), 0.6],
};
const SHADE = { right: 5, down: 14, share: 0.34, colour: dyeOf('#0d2440') } as const;
/** One of them is painted anew at most so often while the light turns. */
const CLOUD_S = 0.4;

/** What falls in a season: a few, each on a way of its own. */
const FALLS: readonly { readonly seasons: readonly Dressed[]; readonly name: string; readonly count: number }[] = [
  { seasons: AUTUMNS, name: 'leaf', count: 7 },
  { seasons: ['snow'], name: 'flake', count: 12 },
];

/** How long it takes until all of it moves, in seconds, and how long until all is as the land is played. */
const COMES_S = 5;
const LEAVES_MS = 1100;
const LANTERNS_S = 1.5;

const mix = (out: Uint8Array, from: Uint8Array, to: Uint8Array, share: number) => {
  for (let i = 0; i < out.length; i++)
    out[i] = (from[i] as number) + ((to[i] as number) - (from[i] as number)) * share + 0.5;
};
interface Clothes {
  readonly light: Light;
  /** The picture of all colours, and the same by day. */
  readonly now: Uint8Array;
  readonly byDay: Uint8Array;
}

export function createLiving({ renderer, ground, play }: LivingOf): Living {
  const element = el('div', 'living');
  element.setAttribute('aria-hidden', 'true');
  element.hidden = true;
  const clouds = CLOUDS.map((of) => {
    const canvas = createCloudPicture();
    canvas.style.width = canvas.style.height = `${of.size}vmax`;
    return { ...of, canvas, cloud: cloudOf(of.seed, CLOUD, 0.5) };
  });
  const falls = FALLS.map(({ seasons, name, count }) => {
    const all = el('div', name);
    all.append(...Array.from({ length: count }, () => el('i')));
    return { seasons, all, each: [...all.children] as HTMLElement[] };
  });
  element.append(...clouds.map(({ canvas }) => canvas), ...falls.map(({ all }) => all));

  // The colours of every hour in every season, each made when it is first needed.
  const palette = createPalette();
  const known = new Map<string, Uint8Array>();
  function coloursOf(look: Look, season: Dressed): Uint8Array {
    const hour = look === 'morning' ? 'day' : look;
    const key = `${hour} ${season}`;
    const all = known.get(key);
    if (all) return all;
    palette.paint(hour, hour, 1, season === 'spring' ? SPRING : season);
    const made = (palette.image.image.data as Uint8Array).slice();
    known.set(key, made);
    return made;
  }
  const clothes = (): Clothes => {
    const size = coloursOf('day', 'green').length;
    return { light: freshLight(), now: new Uint8Array(size), byDay: new Uint8Array(size) };
  };
  /** What the land wears, and what it wore when one left. */
  const [worn, last] = [clothes(), clothes()];

  let isOn = false;
  /** Milliseconds since the last picture, seconds since one came, and those of the day. */
  let since = 0;
  let time = 0;
  let hours = 0;
  /** The first hour and the season the day began with, and the scene that wears it. */
  let level: Play['level'] | undefined;
  let [first, season]: [Hour, Season] = ['day', 'green'];
  let scene: LevelScene | undefined;
  let halo: ReturnType<typeof haloFor> | undefined;
  let preparing: Warming | undefined;
  /** Its night can be shown: until it could for the first time the first hour stays. */
  let isReady = false;
  let isHeld = true;
  let readyAt = 0;
  /** How brightly the lights along the roads burn. */
  let burns = 0;
  let shown = '';
  let lightAt = 0;
  let cloudAt = 0;
  let turn = 0;
  /** Milliseconds since one left. */
  let gone: number | undefined;

  /** The lights along the roads, as on the islands. */
  function haloFor(on: LevelScene) {
    const { map } = play().level;
    const spots = lanternsOf(map);
    const material = haloOf();
    const flame = (material.uniforms.flame as { value: Color }).value;
    const shape = haloShape(
      spots.map((at) => {
        const { x, z } = toWorld(at.q, at.r);
        return { x: x + 0.62, y: surfaceAt(map, at) + 0.5, z: z + 0.1 };
      }),
    );
    const mesh = new Mesh(shape, material);
    mesh.renderOrder = 2;
    const full = flame.clone();
    flame.setScalar(0);
    on.parts.scene.add(mesh);
    return { mesh, flame, full, lit: [...play().state.towers, ...spots.map(burning)] };
  }
  function putOut(): void {
    halo?.mesh.removeFromParent();
    halo?.mesh.geometry.dispose();
    halo?.mesh.material.dispose();
    if (scene) scene.parts.lit = undefined;
    halo = undefined;
  }

  /** What shows a night is asked for, and all that the night needs of the graphics card is made before anyone sees it. */
  function* prepare(on: LevelScene): Warming {
    let isHere = false;
    void on.loadLight().then(() => {
      isHere = true;
    });
    while (!isHere) yield false;
    halo = haloFor(on);
    yield false;
    on.parts.lit = halo.lit;
    on.parts.light.show(halo.lit, performance.now());
    yield false;
    yield* warm(renderer, [on.parts]);
  }

  function paint(image: DataTexture, dots: Uint8Array): void {
    (image.image.data as Uint8Array).set(dots);
    image.needsUpdate = true;
  }
  function wear(): void {
    if (!scene) return;
    const { sky, palette: colours } = scene.parts;
    paint(colours.image, worn.now);
    paint(colours.byDay, worn.byDay);
    sky.wear(worn.light);
    if (halo) {
      halo.mesh.visible = worn.light.dark * burns > 0;
      halo.flame.copy(halo.full).multiplyScalar(worn.light.dark * burns);
    }
  }
  /** Dresses it for a moment: the season changes only while the hour stays. */
  function dressFor({ look, next, turned, season: now, nextSeason, dressed }: Moment): void {
    blendLight(worn.light, LOOKS[look], LOOKS[next], turned);
    const dressedAs = dressed === 1 ? nextSeason : now;
    const isChanging = dressed > 0 && dressed < 1;
    if (isChanging) mix(worn.now, coloursOf(look, now), coloursOf(look, nextSeason), dressed);
    else mix(worn.now, coloursOf(look, dressedAs), coloursOf(next, dressedAs), turned);
    mix(worn.byDay, coloursOf('day', now), coloursOf('day', nextSeason), dressed);
  }

  /** The light of this moment; true if it is another than on the glass. */
  function light(moment: Moment): boolean {
    const { look, turned, season: now, dressed } = moment;
    // Where it is night from the start the lights along the roads come softly.
    burns = isReady ? smooth((time - readyAt) / LANTERNS_S) : 0;
    const key = [look, turned, now, dressed, look === 'night' && burns].join();
    if (key === shown || (time - lightAt < LIGHT_S && shown !== '')) return false;
    [shown, lightAt] = [key, time];
    dressFor(moment);
    wear();
    return true;
  }
  function colourClouds({ look, next, turned }: Moment, isAll: boolean): void {
    const [from, to] = [CLOUDS_AT[look], CLOUDS_AT[next]];
    element.style.setProperty('--clouds', `${from[2] + (to[2] - from[2]) * turned}`);
    if (!isAll && (turned === 0 || time - cloudAt < CLOUD_S)) return;
    cloudAt = time;
    const between = (i: 0 | 1) =>
      from[i].map((value, k) => value + ((to[i][k] as number) - value) * turned) as unknown as Dye;
    turn = (turn + 1) % clouds.length;
    for (const [i, { canvas, cloud }] of clouds.entries())
      if (isAll || i === turn) paintCloud(canvas, cloud, [between(0), between(1)], SHADE);
  }
  /** Moves what drifts, passes and falls. `share`: how much of all that there is. */
  function move({ season: now, nextSeason, dressed }: Moment, share: number): void {
    const wave = (long: number, from = 0) => Math.sin((time / long + from) * 2 * Math.PI);
    // Never so far that one sees where the picture ends.
    const [x, y, size] = [1.3 * wave(41), 1.2 * wave(57, 0.2), 0.042 + 0.012 * wave(71)];
    ground.style.transform = `translate(${x * share}%, ${y * share}%) scale(${1 + size * share})`;
    element.style.opacity = `${share}`;
    for (const { canvas, size: wide, y: high, long, from } of clouds) {
      const way = (time / long + from) % 1;
      canvas.style.transform = `translate(calc(${way} * (100vw + ${wide}vmax) - ${wide}vmax), ${high + 2 * wave(long / 2)}vh)`;
    }
    for (const { seasons, all, each } of falls) {
      const seen = (seasons.includes(now) ? 1 - dressed : 0) + (seasons.includes(nextSeason) ? dressed : 0);
      all.hidden = seen === 0;
      if (seen === 0) continue;
      all.style.opacity = `${seen}`;
      for (const [i, thing] of each.entries()) {
        const [long, column, sways] = [15 + 9 * chance(i, 1), 100 * chance(i, 2), 3 + 4 * chance(i, 3)];
        const down = (time / long + chance(i, 4)) % 1;
        const side = column + sways * wave(long / 3, chance(i, 5));
        const lean = 50 * wave(long / 4, chance(i, 6));
        thing.style.transform = `translate(${side}vw, ${down * 112 - 6}vh) rotate(${lean}deg) scaleY(${0.55 + 0.45 * wave(long / 5)})`;
      }
    }
  }

  /** Another scene is on the glass, or another land: it is dressed at once, and made ready for the night. */
  function follow(): void {
    const { scene: next, level: on, hour } = play();
    if (next === scene) return;
    putOut();
    [scene, shown, preparing, isReady, burns] = [next, '', prepare(next), false, 0];
    if (on === level) return;
    [level, hours, first, season, isHeld] = [on, 0, hour, on.look.season, true];
  }
  function rest(): void {
    putOut();
    if (scene) {
      // The scene paints this one only when its season is another, and knows nothing of ours.
      paint(scene.parts.palette.byDay, coloursOf('day', season));
      scene.parts.sky.wear();
    }
    ground.style.transform = '';
    element.hidden = true;
    [isOn, scene, level, preparing, gone] = [false, undefined, undefined, undefined, undefined];
  }

  return {
    element,
    get hour() {
      if (!isOn) return undefined;
      const { look, next, turned } = momentAt(hours, first, season);
      const most = turned > 0.5 ? next : look;
      return most === 'morning' ? 'day' : most;
    },
    begin() {
      gone = undefined;
      if (isOn) return;
      [isOn, time, since, shown] = [true, 0, 0, ''];
      element.hidden = false;
      follow();
      const moment = momentAt(0, first, season);
      dressFor(moment);
      colourClouds(moment, true);
      move(moment, 0);
    },
    leave(isAtOnce) {
      if (!isOn || (gone !== undefined && !isAtOnce)) return;
      if (isAtOnce) {
        // It may be another by now, and was never dressed.
        if (play().scene !== scene) scene = undefined;
        rest();
        return;
      }
      gone = 0;
      last.now.set(worn.now);
      last.byDay.set(worn.byDay);
      blendLight(last.light, worn.light, worn.light, 0);
    },
    step(elapsed) {
      if (!isOn) return false;
      since += Math.min(elapsed, MOST_MS);
      // Another scene has the light of its own hour, and nobody is to see that.
      if (since < PICTURE_MS && gone === undefined && play().scene === scene) return false;
      const passed = since;
      since = 0;
      time += passed / 1000;
      follow();
      const moment = momentAt(hours, first, season);
      if (gone !== undefined) {
        gone += passed;
        const share = smooth(gone / LEAVES_MS);
        if (share === 1) {
          rest();
          return true;
        }
        // To the light in which one plays, wherever the day was.
        const { hour, level: on } = play();
        mix(worn.now, last.now, coloursOf(hour, on.look.season), share);
        mix(worn.byDay, last.byDay, coloursOf('day', on.look.season), share);
        blendLight(worn.light, last.light, LIGHTS[hour], share);
        wear();
        move(moment, Math.min(1, smooth(time / COMES_S)) * (1 - share));
        return true;
      }
      const isDrawn = preparing?.next();
      if (isDrawn?.done) [preparing, isReady, isHeld, readyAt] = [undefined, true, false, time];
      const stays = DAY.find(({ look }) => look === first)?.stays ?? 0;
      hours += passed / 1000;
      if (isHeld) hours = Math.min(hours, stays);
      colourClouds(moment, false);
      move(moment, smooth(time / COMES_S));
      return light(moment) || isDrawn?.value === true;
    },
  };
}

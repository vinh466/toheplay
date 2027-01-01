// The way from one picture to another: the view travels, and a soft veil of cloud closes over what must be built
// meanwhile. The browser moves all of it by itself, for only `transform` and `opacity` change: making a land may hold up
// this thread for as long as it needs, and the cloud still goes on. It is a file of what comes later (late.ts); before it
// is here one picture simply takes the place of the other.
import type { Hour } from '../rules/level.ts';
import { type Cloud, cloudOf, createCloudPicture, dyeOf, MIST, paintCloud } from './cloud.ts';
import { el } from './ui/dom.ts';

/** `down`: to a land; `up`: away from it; `over`: up from one and down to the next. */
export type Way = 'up' | 'down' | 'over';
export interface Crossing {
  readonly way: Way;
  /** The light the cloud lies in. */
  readonly hour: Hour;
  /** Where on the page one goes down to; else to its middle. */
  readonly at?: { readonly x: number; readonly y: number } | undefined;
  /** What takes long and changes nothing one sees: done while the veil closes. */
  make?(): void;
  /** Puts another picture under the closed veil. */
  change(): void;
  /** That draws nothing by itself, so it is done as soon as the cloud moves, and the way is shorter. */
  readonly isQuiet?: boolean;
  /** It is closed: what was seen until now may be put away. */
  shut?(): void;
  /** What is worth a moment more under the veil, for the picture would soon change once more. It never fails. */
  readonly wait?: Promise<unknown> | undefined;
}
export interface Veil {
  readonly element: HTMLElement;
  /** One is still leaving what was: that answers no more. What comes after it answers from its first moment. */
  readonly isClosing: boolean;
  /** It closes or is closed: nothing under it need be drawn. */
  readonly isShut: boolean;
  /** The HUD of what was is still seen: that of what comes is not drawn over it yet. */
  readonly isLeaving: boolean;
  /** Some of it is still seen. */
  readonly isOn: boolean;
  /** Paints one of its pictures, so that none is painted when it is needed; false once all are there. */
  prepare(): boolean;
  cross(to: Crossing): void;
  /** Before each picture. */
  step(now: number): void;
  /** What was on its way is there at once: the player wants something else, or the hub has the game stand still. */
  finish(): void;
}
export interface VeilOf {
  readonly calm: boolean;
  /** What goes nearer and farther under it, and what fades. */
  readonly picture: HTMLElement;
  readonly hud: HTMLElement;
  /** It takes longer than one notices; and then what one waited for is there. */
  late(isLate: boolean): void;
}

/** How long it takes to close. The way to the islands is short, for they are ready. */
const SHUTS_MS: Readonly<Record<Way, number>> = { up: 190, down: 270, over: 250 };
const OPENS_MS = 460;
/** Closed for longer than this it says that one waits. */
const LATE_MS = 400;
/** Nobody waits longer than this for what is only nicer to have. */
const MOST_MS = 1500;
/** Without motion it only fades. */
const CALM_MS = 140;
const LAMPS = 5;
/** So far closed it has the HUD gone. */
const HUD_GONE = 0.45;
/** So far closed it hides all, for the clouds are whole before the ground behind them is. */
const HIDES_ALL = 0.82;

/** The cloud where the light meets it, and in its folds. No white: from the sea and back it should not dazzle. */
const COLOURS: Readonly<Record<Hour, readonly [light: string, fold: string]>> = {
  day: ['#d3e8ed', '#9cc6d4'],
  dusk: ['#c6bdd8', '#929dc2'],
  night: ['#6379a6', '#3b5180'],
};
/** One goes on through the cloud for as long as it is closed, slower and slower. */
const DRIFTS_MS = 7000;

type Frames = Keyframe[];
const grows = (from: number, to: number): Frames => [{ transform: `scale(${from})` }, { transform: `scale(${to})` }];
const IN = 'cubic-bezier(0.45, 0.05, 0.75, 0.5)';
const OUT = 'cubic-bezier(0.2, 0.6, 0.3, 1)';

export function createVeil({ calm, picture, hud, late }: VeilOf): Veil {
  const element = el('div', 'veil');
  element.setAttribute('aria-hidden', 'true');
  element.hidden = true;
  const ground = el('div', 'veil-ground');
  /** Each comes and goes as a whole, and in it drifts its picture of the hour. */
  const puffs = (calm ? [] : [11, 47]).map((seed) => ({
    ...{ seed, holder: el('div', 'veil-cloud'), cloud: undefined as Cloud | undefined },
    at: new Map<Hour, HTMLCanvasElement>(),
  }));
  const clouds = puffs.map(({ holder }) => holder);
  function pictureAt(puff: (typeof puffs)[number], hour: Hour): HTMLCanvasElement {
    const known = puff.at.get(hour);
    if (known) return known;
    const canvas = createCloudPicture();
    const [light, fold] = COLOURS[hour];
    puff.cloud ??= cloudOf(puff.seed, MIST, 0.24);
    paintCloud(canvas, puff.cloud, [dyeOf(light), dyeOf(fold)]);
    puff.at.set(hour, canvas);
    return canvas;
  }
  const lamps = el('div', 'veil-lamps');
  for (let i = 0; i < LAMPS; i++) lamps.append(el('i'));
  element.append(ground, ...clouds, lamps);
  let painted: Hour | undefined;

  let to: Crossing | undefined;
  let phase: 'shuts' | 'shut' | 'opens' = 'shuts';
  /** Pictures since it began to close, or since the change. */
  let pictures = 0;
  let since = 0;
  let isMade = false;
  let isChanged = false;
  let isToldLate = false;
  let isAwaited = false;
  let moving: Animation[] = [];
  let drifting: Animation[] = [];
  /** The last to end of those that close or open it. */
  let longest: Animation | undefined;

  const shutsMs = (way: Way) => (calm ? CALM_MS : SHUTS_MS[way]);
  /** Only what moves is told: the rest of the options is the same for all. */
  function move(what: Element, frames: Frames, duration: number, more: KeyframeAnimationOptions = {}): Animation {
    const one = what.animate(frames, { duration, fill: 'both', ...more });
    moving.push(one);
    return one;
  }
  function still(): void {
    for (const one of moving) one.cancel();
    moving = [];
  }

  /** How far it is closed, from 0 to 1. */
  function closed(): number {
    if (!to || phase === 'shut') return to ? 1 : 0;
    const { duration = 1 } = longest?.effect?.getTiming() ?? {};
    const share = Math.min(1, Number(longest?.currentTime ?? 0) / Number(duration));
    return phase === 'opens' ? 1 - share : share;
  }

  /** `from`: one turned back, or went on, before the last way was at its end, so it closes from where it is. */
  function shut({ way, hour, at }: Crossing, from: number): void {
    const long = shutsMs(way);
    still();
    settle();
    if (hour !== painted) {
      const [light, fold] = COLOURS[hour];
      for (const puff of puffs) puff.holder.replaceChildren(pictureAt(puff, hour));
      ground.style.background = `linear-gradient(color-mix(in srgb, ${light} 35%, ${fold}), ${fold})`;
    }
    painted = hour;
    element.hidden = false;
    element.style.pointerEvents = 'auto';
    longest = move(ground, [{ opacity: 0 }, { opacity: calm ? 0.5 : 0.15, offset: 0.5 }, { opacity: 1 }], long);
    move(hud, [{ opacity: 1 }, { opacity: 0, offset: calm ? 1 : HUD_GONE }, { opacity: 0 }], long);
    if (!calm) {
      const isDown = way === 'down';
      const { style } = picture;
      style.transformOrigin = isDown && at ? `${at.x}px ${at.y}px` : '50% 50%';
      move(picture, grows(1, isDown ? 1.55 : 0.93), long, { easing: IN });
      const fades = [{ opacity: 0 }, { opacity: 1, offset: 0.75 }, { opacity: 1 }];
      for (const [i, cloud] of clouds.entries()) {
        move(cloud, fades, long);
        move(cloud, isDown ? grows(0.62 - i * 0.12, 1) : grows(1.5 + i * 0.4, 1), long, { easing: OUT });
      }
    }
    for (const one of moving) one.currentTime = from * long;
    for (const [i, puff] of puffs.entries()) {
      const aside = `translate(${i === 0 ? -9 : 10}%, ${i === 0 ? 5 : -6}%)`;
      const far = [{ transform: 'none' }, { transform: `scale(${way === 'up' ? 0.75 : 1.5 + i * 0.4}) ${aside}` }];
      drifting.push(
        pictureAt(puff, hour).animate(far, {
          duration: DRIFTS_MS,
          fill: 'both',
          easing: 'cubic-bezier(0.1, 0.5, 0.5, 1)',
        }),
      );
    }
    // They light by themselves once one has waited, also while this thread builds.
    const wait = long + LATE_MS;
    move(lamps, [{ opacity: 0 }, { opacity: 1 }], 200, { delay: wait });
    for (const [i, lamp] of [...lamps.children].entries()) {
      const [from, lit] = [0.05 + i * 0.13, 0.13 + i * 0.13];
      const frames = [0.2, 0.2, 1, 1, 0.2].map((opacity, n) => ({
        opacity,
        offset: [0, from, lit, 0.9, 1][n] as number,
      }));
      move(lamp, frames, 2400, { delay: wait, iterations: Number.POSITIVE_INFINITY });
    }
  }

  /** Who was told to wait is told once that it is over. */
  function arrive(): void {
    if (isToldLate) late(false);
    isToldLate = false;
  }
  function open({ way }: Crossing): void {
    arrive();
    still();
    element.style.pointerEvents = 'none';
    const long = calm ? 2 * CALM_MS : OPENS_MS;
    // What comes is seen from the first moment, and the last of the cloud goes slowly. The clouds alone hide all, so the
    // ground behind them is gone first.
    longest = move(
      ground,
      [{ opacity: calm ? 1 : 0.6 }, { opacity: 0, offset: calm ? 1 : 0.25 }, { opacity: 0 }],
      long,
    );
    move(
      hud,
      [{ opacity: 0 }, { opacity: 0, offset: calm ? 0 : 0.2 }, { opacity: 1, offset: 0.8 }, { opacity: 1 }],
      long,
    );
    move(lamps, [{ opacity: 0 }, { opacity: 0 }], long);
    if (calm) return;
    const isDown = way !== 'up';
    picture.style.transformOrigin = '50% 50%';
    move(picture, grows(isDown ? 0.95 : 1.2, 1), long, { easing: OUT });
    for (const [i, cloud] of clouds.entries()) {
      move(cloud, [{ opacity: 1 }, { opacity: 0.5 - i * 0.2, offset: 0.18 }, { opacity: 0 }], long);
      move(cloud, isDown ? grows(1, 1.7 + i * 0.5) : grows(1, 0.72 - i * 0.1), long, { easing: OUT });
    }
  }
  function settle(): void {
    for (const one of drifting) one.cancel();
    drifting = [];
  }
  function rest(): void {
    arrive();
    still();
    settle();
    element.hidden = true;
    [to, longest] = [undefined, undefined];
    phase = 'shuts';
  }

  function make(): void {
    if (isMade) return;
    isMade = true;
    to?.make?.();
  }
  function change(): void {
    make();
    isChanged = true;
    isAwaited = to?.wait !== undefined;
    void to?.wait?.then(() => {
      isAwaited = false;
    });
    to?.change();
  }

  return {
    element,
    get isClosing() {
      return to !== undefined && !isChanged;
    },
    get isShut() {
      return to !== undefined && phase !== 'opens';
    },
    get isLeaving() {
      return to !== undefined && phase === 'shuts' && closed() < (calm ? 1 : HUD_GONE);
    },
    get isOn() {
      return to !== undefined;
    },
    prepare() {
      for (const hour of ['dusk', 'night', 'day'] as const)
        for (const puff of puffs)
          if (!puff.at.has(hour)) {
            pictureAt(puff, hour);
            return true;
          }
      return false;
    },
    cross(next) {
      const from = closed();
      // One way at a time: the first is at its end before the next begins.
      if (to && !isChanged) change();
      if (to && phase === 'shuts') to.shut?.();
      arrive();
      to = next;
      shut(next, from);
      [phase, pictures, isMade, isChanged, since] = ['shuts', 0, false, false, performance.now()];
    },
    step(now) {
      if (!to) return;
      pictures += 1;
      if (phase === 'opens') {
        if (longest?.playState === 'finished') rest();
        return;
      }
      const waited = now - since - shutsMs(to.way);
      if (waited > LATE_MS && !isToldLate) {
        isToldLate = true;
        late(true);
      }
      if (phase === 'shuts') {
        // With its first picture it is on its way; from then on it needs this thread no more.
        if (pictures < 2) return;
        if (!isMade) make();
        else if (closed() >= (calm ? 1 : HIDES_ALL)) phase = 'shut';
        const wasChanged = isChanged;
        if (!isChanged && (phase === 'shut' || to.isQuiet)) change();
        if (phase === 'shut') to.shut?.();
        // The change and the first picture after it are one picture each.
        if (phase !== 'shut' || !wasChanged) return;
      }
      if (!isAwaited || waited > MOST_MS) {
        // The first picture of what is under it is drawn right after this, and the cloud moves once it is there.
        phase = 'opens';
        open(to);
      }
    },
    finish() {
      if (!to) return;
      if (!isChanged) change();
      if (phase === 'shuts') to.shut?.();
      rest();
    },
  };
}

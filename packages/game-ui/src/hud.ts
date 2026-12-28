// The HUD at the top of a game (REQ-GAMES-009; v1's kit, its hud.ts, without its Menu button: in P3 the hub's top bar
// is the one way back). Three zones: the start (the score), the centre (the game's own) and the end (the best). A
// stat is a number in a box that counts up to a new value; the best box follows the score past the old best and
// lights up. Styles: `@toheplay/game-ui/hud.css`, on the look's tokens.
import { prefersReducedMotion } from './motion.ts';

/** How long a value counts up. */
export const COUNT_MS = 380;

/** A whole number with its thousands grouped by a no-break space, as Vietnamese readers expect (look §1): `12 480`. */
export function formatScore(value: number): string {
  const n = Math.trunc(value);
  const digits = String(Math.abs(n));
  const groups: string[] = [];
  for (let end = digits.length; end > 0; end -= 3) groups.unshift(digits.slice(Math.max(0, end - 3), end));
  return `${n < 0 ? '−' : ''}${groups.join('\u00a0')}`;
}

const UNITS: readonly (readonly [size: number, unit: string])[] = [
  [1e12, 'T'],
  [1e9, 'B'],
  [1e6, 'M'],
  [1e3, 'K'],
];

/**
 * A score of at least 0 in at most `maxChars` characters, for a box that cannot grow: in full while it fits
 * (`812 345`), then in its own unit with up to two decimals (`12,48M`; a point in English). Digits are cut, never
 * rounded up, so it never shows more than the score is. The shortest form when nothing fits. From v1's kit.
 */
export function formatCompact(value: number, maxChars: number, locale: 'vi' | 'en' = 'vi'): string {
  const full = formatScore(value);
  const own = UNITS.find(([size]) => value >= size);
  if (full.length <= maxChars || !own) return full;
  const [size, unit] = own;
  let text = full;
  for (const scale of [100, 10, 1]) {
    // size / scale is a whole number, so the cut is exact.
    const cut = Math.floor(value / (size / scale)) / scale;
    text = `${String(cut).replace('.', locale === 'vi' ? ',' : '.')}${unit}`;
    if (text.length <= maxChars) break;
  }
  return text;
}

/** Where a value counting from `from` to `to` is after `progress` (0…1) of the time: fast first, then settling. */
export function countUp(from: number, to: number, progress: number): number {
  const p = Math.min(1, Math.max(0, progress));
  return Math.round(from + (to - from) * (1 - (1 - p) ** 3));
}

export interface Stat {
  readonly element: HTMLElement;
  /** The value on screen, which trails the real one while it counts up. */
  readonly shown: number;
  /** Shows a value; `animate` counts up to it, and pops the box when it grows. */
  set(value: number, animate?: boolean): void;
  setLabel(label: string): void;
}

export interface ScoreBoard {
  readonly score: Stat;
  readonly best: Stat;
  /** The score now: the best box follows it once it passes the best, and lights up (a record). */
  set(score: number, animate?: boolean): void;
  /** The best score before this game, from the game's save (REQ-GAMES-011). */
  setBest(best: number): void;
}

export interface Hud {
  readonly element: HTMLElement;
  readonly start: HTMLElement;
  readonly center: HTMLElement;
  readonly end: HTMLElement;
  stat(label: string, options?: { place?: 'start' | 'end'; format?: (value: number) => string }): Stat;
  /** `format` writes both numbers: `formatCompact` in a game whose scores outgrow the box. */
  score(labels: { score: string; best: string }, options?: { format?: (value: number) => string }): ScoreBoard;
}

/** The frame clock the HUD counts with; tests give their own. */
export interface Frames {
  request(callback: (now: number) => void): number;
  cancel(handle: number): void;
  now(): number;
}

const browserFrames: Frames = {
  request: (callback) => requestAnimationFrame(callback),
  cancel: (handle) => cancelAnimationFrame(handle),
  now: () => performance.now(),
};

export function createHud(options: { parent: HTMLElement; frames?: Frames; reducedMotion?: boolean }): Hud {
  const frames = options.frames ?? browserFrames;
  const still = options.reducedMotion ?? prefersReducedMotion();
  const doc = options.parent.ownerDocument;
  const node = <K extends keyof HTMLElementTagNameMap>(tag: K, className: string, text?: string) => {
    const element = doc.createElement(tag);
    element.className = className;
    if (text !== undefined) element.textContent = text;
    return element;
  };
  const element = node('header', 'tohe-hud');
  const start = node('div', 'tohe-hud-start');
  const center = node('div', 'tohe-hud-center');
  const end = node('div', 'tohe-hud-end');
  element.append(start, center, end);
  options.parent.prepend(element);

  const stat = (
    label: string,
    statOptions: { place?: 'start' | 'end'; format?: (value: number) => string } = {},
    best = false,
  ): Stat & { onFrame?: (shown: number) => void } => {
    const box = node('div', best ? 'tohe-stat tohe-stat-best' : 'tohe-stat');
    const labelNode = node('span', 'tohe-stat-label', label);
    const value = node('span', 'tohe-stat-value', '0');
    box.append(labelNode, value);
    (statOptions.place === 'end' ? end : start).append(box);
    const write = (n: number) => {
      value.textContent = (statOptions.format ?? formatScore)(n);
    };
    let shown = 0;
    let handle: number | undefined;
    const result: Stat & { onFrame?: (shown: number) => void } = {
      element: box,
      get shown() {
        return shown;
      },
      set(next, animate = false) {
        if (handle !== undefined) frames.cancel(handle);
        handle = undefined;
        const from = shown;
        if (!animate || still || from === next) {
          shown = next;
          write(shown);
          result.onFrame?.(shown);
          return;
        }
        if (next > from) bump(box);
        const began = frames.now();
        const step = (now: number) => {
          const progress = (now - began) / COUNT_MS;
          // The last frame shows the value itself, so a count to a non-integer ends too.
          shown = progress >= 1 ? next : countUp(from, next, progress);
          write(shown);
          result.onFrame?.(shown);
          handle = progress >= 1 ? undefined : frames.request(step);
        };
        handle = frames.request(step);
      },
      setLabel(next) {
        labelNode.textContent = next;
      },
    };
    return result;
  };

  return {
    element,
    start,
    center,
    end,
    stat: (label, statOptions) => stat(label, statOptions),
    score(labels, options = {}) {
      const score = stat(labels.score, options);
      const best = stat(labels.best, { ...options, place: 'end' }, true);
      let before = 0;
      const follow = (shown: number) => {
        best.set(Math.max(before, shown));
        best.element.classList.toggle('is-record', shown > before && before > 0);
      };
      score.onFrame = follow;
      return {
        score,
        best,
        set: (value, animate) => score.set(value, animate),
        setBest(value) {
          before = value;
          follow(score.shown);
        },
      };
    },
  };
}

/** A short pop of an element, restarted when it is already popping. */
export function bump(element: HTMLElement): void {
  element.classList.remove('tohe-bump');
  void element.offsetWidth; // restarts the CSS animation
  element.classList.add('tohe-bump');
}

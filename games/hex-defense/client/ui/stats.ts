// The line above the map: lives, gold, the wave, and how fast time goes.
import type { Copy } from './copy.ts';
import { button, el, icon, write } from './dom.ts';

/** Two sliders. */
const SLIDERS = 'M4 8h9m4 0h3M4 16h3m4 0h9M15 5.5v5M9 13.5v5';

export interface Stats {
  readonly element: HTMLElement;
  show(now: { lives: number; gold: number; wave: number; waves: number; speed: number }): void;
}

export function createStats(copy: Copy, onSpeed: () => void, onSettings: () => void): Stats {
  const element = el('div', 'stats');
  const stat = (label: string): HTMLElement => {
    const box = el('div', 'stat');
    const value = el('b');
    box.append(el('span', '', label), value);
    element.append(box);
    return value;
  };
  const lives = stat(copy.lives);
  const gold = stat(copy.gold);
  const wave = stat(copy.wave);
  const times = el('span');
  const speed = button('', onSpeed, el('span', 'word', copy.speed), ' ', times);
  speed.id = 'speed';
  const settings = button('', onSettings, icon(SLIDERS));
  settings.id = 'settings';
  settings.setAttribute('aria-label', copy.settings.open);
  element.append(speed, settings);
  return {
    element,
    show(now) {
      write(lives, String(now.lives));
      write(gold, String(now.gold));
      write(wave, `${now.wave}/${now.waves}`);
      write(times, `${now.speed}×`);
    },
  };
}

// The line above the map: lives, gold, the wave, and how fast time goes.
import type { Copy } from './copy.ts';
import { button, el, write } from './dom.ts';

export interface Stats {
  readonly element: HTMLElement;
  show(now: { lives: number; gold: number; wave: number; waves: number; speed: number }): void;
}

export function createStats(copy: Copy, onSpeed: () => void): Stats {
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
  const speed = button('', onSpeed);
  speed.id = 'speed';
  element.append(speed);
  return {
    element,
    show(now) {
      write(lives, String(now.lives));
      write(gold, String(now.gold));
      write(wave, `${now.wave}/${now.waves}`);
      write(speed, copy.speed(now.speed));
    },
  };
}

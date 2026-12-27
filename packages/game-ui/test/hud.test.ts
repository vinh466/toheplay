import { describe, expect, it } from 'vitest';
import { COUNT_MS, countUp, createHud, formatCompact, formatScore } from '../src/hud.ts';
import { FakeDocument, type FakeElement, manualFrames } from './support.ts';

function hud(reducedMotion = false) {
  const parent = new FakeDocument().createElement('main');
  const frames = manualFrames();
  const made = createHud({ parent: parent as unknown as HTMLElement, frames, reducedMotion });
  const value = (stat: { element: HTMLElement }) =>
    (stat.element as unknown as FakeElement).find('tohe-stat-value')[0]?.textContent;
  return { parent, frames, made, value };
}

describe('formatScore', () => {
  it.each([
    [0, '0'],
    [999, '999'],
    [1000, '1\u00a0000'],
    [12480, '12\u00a0480'],
    [1234567, '1\u00a0234\u00a0567'],
    [-4500, '−4\u00a0500'],
    [12.9, '12'],
  ])('writes %d as %s, grouped by a no-break space (look §1)', (n, text) => {
    expect(formatScore(n)).toBe(text);
  });
});

describe('formatCompact', () => {
  it.each([
    [9_999_999, 9, 'vi', '9\u00a0999\u00a0999'],
    [12_345_678, 9, 'vi', '12,34M'],
    [12_345_678, 9, 'en', '12.34M'],
    [56_000_000, 9, 'vi', '56M'],
    [0, 9, 'vi', '0'],
    [12_288, 6, 'vi', '12\u00a0288'],
    [812_999, 6, 'vi', '812,9K'],
  ] as const)('writes %d in at most %d characters (%s) as %s', (value, chars, locale, text) => {
    const written = formatCompact(value, chars, locale);
    expect(written.replaceAll('\u00a0', ' ')).toBe(text.replaceAll('\u00a0', ' '));
    expect(written.length).toBeLessThanOrEqual(chars);
  });
});

describe('countUp', () => {
  it('starts at from, ends at to, and never passes it', () => {
    expect(countUp(10, 110, 0)).toBe(10);
    expect(countUp(10, 110, 1)).toBe(110);
    expect(countUp(10, 110, 2)).toBe(110);
    expect(countUp(10, 110, -1)).toBe(10);
    let last = 10;
    for (let p = 0; p <= 1; p += 0.05) {
      const now = countUp(10, 110, p);
      expect(now).toBeGreaterThanOrEqual(last);
      last = now;
    }
  });

  it('is fast first, then settles', () => {
    expect(countUp(0, 100, 0.5)).toBeGreaterThan(50);
  });
});

describe('createHud', () => {
  it('puts a header with three zones first in the parent', () => {
    const { parent, made } = hud();
    expect(parent.children[0]).toBe(made.element);
    expect((made.element as unknown as FakeElement).children.map((c) => c.className)).toEqual([
      'tohe-hud-start',
      'tohe-hud-center',
      'tohe-hud-end',
    ]);
  });

  it('shows a value at once, formatted', () => {
    const { made, value } = hud();
    const stat = made.stat('Lượt');
    stat.set(12480);
    expect(value(stat)).toBe('12\u00a0480');
    expect(stat.shown).toBe(12480);
  });

  it('counts up to a value over COUNT_MS, and pops the box when it grows', () => {
    const { made, frames, value } = hud();
    const stat = made.stat('Điểm');
    stat.set(100, true);
    expect((stat.element as unknown as FakeElement).classList.contains('tohe-bump')).toBe(true);
    frames.advance(COUNT_MS / 2);
    expect(stat.shown).toBeGreaterThan(0);
    expect(stat.shown).toBeLessThan(100);
    frames.advance(COUNT_MS);
    expect(stat.shown).toBe(100);
    expect(value(stat)).toBe('100');
    expect(frames.pending).toBe(0);
  });

  it('a count to a value that is not a whole number ends too', () => {
    const { made, frames } = hud();
    const stat = made.stat('Điểm', { format: String });
    stat.set(10.5, true);
    frames.advance(COUNT_MS + 1);
    expect(stat.shown).toBe(10.5);
    expect(frames.pending).toBe(0);
  });

  it('jumps when the player prefers reduced motion', () => {
    const { made, frames } = hud(true);
    const stat = made.stat('Điểm');
    stat.set(100, true);
    expect(stat.shown).toBe(100);
    expect(frames.pending).toBe(0);
  });

  it('a new value cancels a count under way', () => {
    const { made, frames } = hud();
    const stat = made.stat('Điểm');
    stat.set(100, true);
    frames.advance(10);
    stat.set(5);
    expect(stat.shown).toBe(5);
    expect(frames.pending).toBe(0);
  });

  it('a custom format and label', () => {
    const { made, value } = hud();
    const stat = made.stat('Combo', { place: 'end', format: (n) => `×${n}` });
    stat.set(3);
    stat.setLabel('Chuỗi');
    expect(value(stat)).toBe('×3');
    const end = (made.end as unknown as FakeElement).children[0];
    expect(end).toBe(stat.element);
    expect(end?.find('tohe-stat-label')[0]?.textContent).toBe('Chuỗi');
  });

  it('the best follows the score past the old best, and lights up as a record', () => {
    const { made } = hud();
    const board = made.score({ score: 'Điểm', best: 'Kỷ lục' });
    const best = board.best.element as unknown as FakeElement;
    board.setBest(500);
    expect(board.best.shown).toBe(500);
    board.set(300);
    expect(board.best.shown).toBe(500);
    expect(best.classList.contains('is-record')).toBe(false);
    board.set(800);
    expect(board.best.shown).toBe(800);
    expect(best.classList.contains('is-record')).toBe(true);
  });

  it('a first game (no best yet) is not a record', () => {
    const { made } = hud();
    const board = made.score({ score: 'Điểm', best: 'Kỷ lục' });
    board.set(40);
    expect(board.best.shown).toBe(40);
    expect((board.best.element as unknown as FakeElement).classList.contains('is-record')).toBe(false);
  });
});

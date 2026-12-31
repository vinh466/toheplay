// The line of text and the lesson (client/showing.ts) have one place on the glass between them: who has it, and when.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Thing } from '../client/hud/what.ts';
import { createShowing, type ShowingOf } from '../client/showing.ts';
import { copyFor } from '../client/ui/copy.ts';
import { FIRST_LEVEL } from '../content/levels.ts';
import { newGame } from '../rules/game.ts';

const copy = copyFor('vi');
const STEP = 'Đêm xuống.';

function open() {
  const now = { step: undefined as string | undefined, trouble: undefined as string | undefined, noted: '' };
  const play = {
    ...{ level: FIRST_LEVEL, state: { ...newGame(FIRST_LEVEL), wave: 2 } },
    scene: { view: { height: 700 } },
    seeing: {
      view: () => ({ isWhole: true, isNearest: false, hasHome: false, isSettled: true }),
      danger: () => undefined,
    },
    ...{ acting: { isBook: false, chosen: undefined, things: () => [] }, small: { ratio: 1 } },
  };
  const showing = createShowing({
    ...{ me: 0, copy, play: () => play, speed: () => 1, isReading: () => false, changed: () => {} },
    menus: {
      ...{ screen: 'play', things: () => undefined, isStill: false, isLooking: false },
      get trouble() {
        return now.trouble;
      },
    },
    hud: { boxOf: () => undefined },
    board: {
      note: (line: string) => {
        now.noted = line;
      },
    },
    counting: { with: (things: readonly Thing[]) => things },
    lesson: () =>
      now.step && {
        text: now.step,
        thing: { id: 'tip', place: 'tip', face: { as: 'tip', text: now.step }, says: now.step },
      },
  } as unknown as ShowingOf);
  /** What one reads, and what is said aloud with it. */
  const read = () => {
    showing.mark();
    const lines = showing.things().flatMap(({ face }) => (face.as === 'note' || face.as === 'tip' ? face.text : []));
    return [lines.join(' | '), now.noted];
  };
  return { now, showing, read };
}

describe('a line and a step of the lesson', () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  it('that a wave is over gives way at once: whoever blows the horn within its time has seen the step', () => {
    const { now, showing, read } = open();
    showing.sayAWhile(copy.cleared(2), true);
    expect(read(), 'nothing to teach').toEqual([copy.cleared(2), copy.cleared(2)]);
    now.step = STEP;
    expect(read()).toEqual([STEP, STEP]);
    vi.advanceTimersByTime(10_000);
    expect(read()).toEqual([STEP, STEP]);
  });

  it('what else is to be known stays its time, and then comes the step', () => {
    const { now, showing, read } = open();
    now.step = STEP;
    showing.sayAWhile(copy.simpler, false);
    expect(read()).toEqual([copy.simpler, copy.simpler]);
    vi.advanceTimersByTime(10_000);
    expect(read()).toEqual([STEP, STEP]);
    showing.say(copy.saveFailed);
    vi.advanceTimersByTime(10_000);
    expect(read()).toEqual([copy.saveFailed, copy.saveFailed]);
    showing.unsay(copy.saveFailed);
    now.trouble = 'Đang tải…';
    expect(read()).toEqual(['Đang tải…', 'Đang tải…']);
  });
});

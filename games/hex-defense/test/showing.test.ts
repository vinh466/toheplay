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
  const view = { height: 700, view: {}, goal: {} };
  /** Whether the land was being moved, each time a step looked for its place. */
  const adrift: boolean[] = [];
  const play = {
    ...{ level: FIRST_LEVEL, state: { ...newGame(FIRST_LEVEL), wave: 2 } },
    scene: { view },
    seeing: {
      view: () => ({ isWhole: true, isNearest: false, hasHome: false, isSettled: true }),
      danger: () => undefined,
      isUnsettled: false,
    },
    ...{ acting: { isBook: false, chosen: undefined, things: () => [], placed: () => {} } },
  };
  const showing = createShowing({
    ...{
      me: 0,
      copy,
      play: () => play,
      speed: () => 1,
      isReading: () => false,
      isBuilder: () => true,
      changed: () => {},
    },
    menus: {
      ...{ screen: 'play', things: () => undefined, isStill: false, isLooking: false },
      get trouble() {
        return now.trouble;
      },
    },
    hud: { boxOf: () => undefined, near: () => {}, show: () => {}, draw: () => {} },
    settings: { get: () => undefined },
    board: {
      element: {},
      note: (line: string) => {
        now.noted = line;
      },
    },
    counting: { with: (things: readonly Thing[]) => things },
    lesson: (isAdrift: boolean) => {
      adrift.push(isAdrift);
      return (
        now.step && {
          text: now.step,
          thing: { id: 'tip', place: 'tip', face: { as: 'tip', text: now.step }, says: now.step },
        }
      );
    },
  } as unknown as ShowingOf);
  /** What one reads, and what is said aloud with it. */
  const read = () => {
    showing.mark();
    const lines = showing.things().flatMap(({ face }) => (face.as === 'note' || face.as === 'tip' ? face.text : []));
    return [lines.join(' | '), now.noted];
  };
  return { now, view, adrift, showing, read };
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

  it('looks for its place among what it keeps off once the land rests, and not under the finger that moves it', () => {
    const { now, view, adrift, showing } = open();
    now.step = STEP;
    const draw = (at: number) => {
      adrift.length = 0;
      showing.draw(at);
      return [...adrift];
    };
    showing.tell();
    const drag = () => {
      view.view = view.goal = {};
    };
    drag();
    expect(draw(1000)).toEqual([true]);
    drag();
    expect(draw(1016)).toEqual([true]);
    expect(draw(1032), 'it may go on').toEqual([]);
    expect(draw(1200)).toEqual([false]);
    expect(draw(1400), 'nothing changes').toEqual([]);
  });
});

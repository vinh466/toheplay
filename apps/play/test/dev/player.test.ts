// What the agent's player makes of its orders and of what it sees, without a browser (dev/player/).
import type { Browser } from '@playwright/test';
import { describe, expect, it } from 'vitest';
import { Player } from '../../dev/player/player.ts';
import { limitOf, readStep } from '../../dev/player/steps.ts';
import { inviteIn, type Target } from '../../dev/player/target.ts';
import { codeAt, placeIn, Trouble } from '../../dev/player/trouble.ts';
import { changesOf, linesOf } from '../../dev/player/words.ts';

describe('a step', () => {
  it('is read as an agent writes it', () => {
    expect(readStep('open')).toEqual({ verb: 'open', game: '' });
    expect(readStep('open hex-defense')).toEqual({ verb: 'open', game: 'hex-defense' });
    expect(readStep(' scene  hex-defense/giua-dot ')).toEqual({
      verb: 'scene',
      game: 'hex-defense',
      scene: 'giua-dot',
    });
    expect(readStep('tap Chơi tiếp')).toEqual({ verb: 'tap', name: 'Chơi tiếp' });
    expect(readStep('tap 12, 340.5')).toEqual({ verb: 'tap-at', x: 12, y: 340.5 });
    // A name of one number is a name: the button of `hello` is called so.
    expect(readStep('tap 7')).toEqual({ verb: 'tap', name: '7' });
    expect(readStep('key ArrowLeft')).toEqual({ verb: 'key', key: 'ArrowLeft' });
    expect(readStep('run 2.5')).toEqual({ verb: 'run', seconds: 2.5 });
    expect(readStep('shot')).toEqual({ verb: 'shot', name: '' });
    expect(readStep('keep trum')).toEqual({ verb: 'keep', scene: 'trum' });
  });

  it('that cannot be done says why and how it is written', () => {
    for (const text of ['', 'jump', 'tap', 'key', 'run', 'run 0', 'run -1', 'run 999', 'see all', 'keep', 'scene a'])
      expect(() => readStep(text), text).toThrow('usage: pnpm agent');
    // The screen is 390 by 780: such a tap would touch nothing, and say nothing.
    for (const text of ['tap 390,10', 'tap 10,780']) expect(() => readStep(text), text).toThrow('390 wide');
    expect(readStep('tap 389,779')).toMatchObject({ verb: 'tap-at' });
  });

  it('never leaves its folder', () => {
    for (const text of ['keep ../x', 'shot a/b', 'scene ../x/y', 'scene a/../b', 'open ../api'])
      expect(() => readStep(text), text).toThrow();
  });
});

describe('a player', () => {
  const step = readStep('open hello');
  /** One on a form that answers so; its browser would throw at the first touch. */
  const on = (standing: Target['standing'], seconds?: number) => {
    const target = { name: 'dev', play: 'http://x.localhost', standing } as Target;
    return new Player(target, {} as Browser, seconds === undefined ? undefined : () => seconds);
  };

  it('says why a game that was never built does not open', async () => {
    const asked: string[] = [];
    const player = on(async (path, isAgain) => {
      asked.push(`${path}${isAgain ? ' again' : ''}`);
      return [
        { id: 'hub', build: 'a.1', error: undefined },
        { id: 'hello', build: '', error: 'games/hello/client/main.ts:3 is broken' },
      ];
    });
    const { text, isWell } = await player.do([step]);
    expect(text).toContain('there is no build of it to open');
    expect(text).toContain('BROKEN: hello\n  games/hello/client/main.ts:3 is broken');
    expect(isWell).toBe(false);
    // What ends every answer is about the page that was asked for, though it never came.
    expect(asked).toEqual(['/play/hello again', '/play/hello']);
  });

  it('gives up a step without an end, and is then of no use', async () => {
    let calls = 0;
    const player = on(() => (calls++ === 0 ? new Promise(() => {}) : Promise.resolve([])), 0.05);
    const answer = await player.do([step, readStep('see')]);
    expect(answer).toMatchObject({ isStuck: true, isWell: false });
    expect(answer.text).toMatch(/^> open hello {2}\[\d+\.\d s\] {2}FAILED\n {2}it has no end/);
    expect(answer.text).not.toContain('> see');
  });

  it('has more patience for more to do', () => {
    expect(limitOf(readStep('run 120'))).toBeGreaterThan(5 * 120);
    expect(limitOf(readStep('see'))).toBeLessThan(limitOf(step));
  });

  it('tells the last words of an API that ended by itself, once', async () => {
    const player = on(async () => [{ id: 'api', build: 'a.2', error: undefined, died: 'Error: no pool' }]);
    expect((await player.do([])).text).toBe(
      'WRONG: the api ended by itself and was started again; its last words:\n  Error: no pool',
    );
    expect((await player.do([])).text).toBe('');
  });
});

describe('the words on the screen', () => {
  const outline = `
- main:
  - heading "Hex Defense" [level=1]
  - link "Trò chơi":
    - /url: /play/
  - status: "Đợt 1: đang tới"
  - text: 20 mạng
  - paragraph: Chạm một ô cỏ.
  - 'button "Đợt 1: 10 Lính"'
  - list [ref=1]:
    - listitem: Ô cỏ`;

  it('are the outline without what only holds other things', () => {
    expect(linesOf(outline)).toEqual([
      'heading "Hex Defense" [level=1]',
      'link "Trò chơi"',
      'status: Đợt 1: đang tới',
      '20 mạng',
      'Chạm một ô cỏ.',
      'button "Đợt 1: 10 Lính"',
      'listitem: Ô cỏ',
    ]);
  });

  it('are compared as they come: what went, then what came', () => {
    expect(changesOf(['a', 'b', 'b'], ['b', 'a', 'c'])).toEqual(['- b', '+ c']);
    expect(changesOf(['a'], ['a'])).toEqual(['no word on the screen changed']);
    const many = changesOf(
      [],
      Array.from({ length: 30 }, (_, i) => `line ${i}`),
    );
    expect(many).toHaveLength(25);
    expect(many.at(-1)).toBe('and 6 more lines: see');
  });
});

describe('what went wrong', () => {
  const at = 'http://game-a.x.localhost:7700/1.0.0/assets/index.js';
  const thrown = `TypeError: x is undefined\n    at HTMLButtonElement.<anonymous> (${at}:2:14)`;

  it('is told once, with how often and with the code it happened in', async () => {
    const trouble = new Trouble();
    for (let i = 0; i < 3; i++) trouble.note(thrown);
    trouble.note('404 GET http://x.localhost/missing.json');
    const read = async (url: string) => (url === at ? 'const a = 1;\nconst b = x.push(1);\n' : '');
    expect(await trouble.take(read)).toEqual([
      `3 times: ${thrown}\nthe code there: const b = x.push(1);`,
      '404 GET http://x.localhost/missing.json',
    ]);
    expect(await trouble.take(read)).toEqual([]);
  });

  it('is told without its code when that cannot be read', async () => {
    const trouble = new Trouble();
    trouble.note(thrown);
    expect(await trouble.take(() => Promise.reject(new Error('gone')))).toEqual([thrown]);
  });

  it('is not what the hub asks for and need not get', async () => {
    const trouble = new Trouble();
    trouble.note('404 GET http://x.localhost:7700/api/saves/1-2/hello');
    trouble.note('Failed to load resource: the server responded with a status of 404 (Not Found)');
    trouble.note('500 GET http://x.localhost:7700/api/saves/1-2/hello');
    expect(await trouble.take(async () => '')).toEqual(['500 GET http://x.localhost:7700/api/saves/1-2/hello']);
  });

  it('has a place only in a file that was served', () => {
    expect(placeIn('Error\n    at new Function (<anonymous>)\n    at http://a/b.js:3:4')).toEqual({
      url: 'http://a/b.js',
      line: 3,
      column: 4,
    });
    expect(placeIn('Error\n    at new Function (<anonymous>)')).toBeUndefined();
    const small = `${'a'.repeat(500)}HERE${'b'.repeat(500)}`;
    expect(codeAt(small, { url: '', line: 1, column: 501 })).toMatch(/^a{70}HEREb{66}$/);
    expect(codeAt(small, { url: '', line: 9, column: 1 })).toBeUndefined();
  });
});

it('an invite is found in whatever a command prints', () => {
  const plain = '0ABCDEFGHJKMNPQRSTVW';
  const dashed = '0ABCD-EFGHJ-KMNPQ-RSTVW';
  expect(inviteIn(`one invite, for 7 days:\n  ${dashed}\n  http://x/play/join#invite=${plain}`)).toBe(dashed);
  expect(inviteIn(`http://x/play/join#invite=${plain}\n`)).toBe(plain);
  expect(inviteIn('no database\n')).toBeUndefined();
});

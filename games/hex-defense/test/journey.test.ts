// The screens around a game, asked about every glass as the HUD is: the title, the islands, the end of a level, a wave
// told in full and a step of the lesson. The islands are where the sea really puts them.
import type { WebGLRenderer } from 'three';
import { afterAll, describe, expect, it, vi } from 'vitest';
import { chartsOf, LEAST } from '../client/hud/charts.ts';
import { type Ended, ending, type Isle, islands, scouting, tip } from '../client/hud/journey.ts';
import { PLACE_JOURNEY, seaRoom } from '../client/hud/journey-where.ts';
import { PLACE_TITLE, title } from '../client/hud/title.ts';
import { playing, type Seen, type Thing } from '../client/hud/what.ts';
import { type Box, FONTS, type Glass, measureOf, type Placed, stand, standsUpright } from '../client/hud/where.ts';
import { createIslands } from '../client/scene/islands.ts';
import { createStock } from '../client/scene/isle.ts';
import { standIns } from '../client/scene/pieces.ts';
import { ended } from '../client/screens.ts';
import { copyFor } from '../client/ui/copy.ts';
import { JOURNEY_WORDS } from '../client/ui/journey-words.ts';
import { RULES_WORDS } from '../client/ui/rules-words.ts';
import { LAMPS, lampsAt } from '../content/lamps.ts';
import { FIRST_LEVEL } from '../content/levels.ts';
import { ENEMIES, type EnemyKind, isBoss } from '../content/units.ts';
import { newGame } from '../rules/game.ts';
import type { Hour } from '../rules/level.ts';
import { newTally } from '../rules/tally.ts';
import { campaignOf } from './lands.ts';
import { sketches } from './sketches.ts';
import { apart, faults, GLASSES, inside, none, widthOf } from './standing.ts';

const LANGUAGES = ['vi', 'en'] as const;
const { towers: TOWERS } = FIRST_LEVEL;
const on = (list: readonly Thing[], glass: Glass, locale: 'vi' | 'en' = 'vi') =>
  stand(list, { glass, widthOf, copy: copyFor(locale), pages: new Map(), placers: [PLACE_TITLE, PLACE_JOURNEY] });

function everyGlass(ask: (glass: Glass, locale: 'vi' | 'en', where: string) => void) {
  for (const [width, height, isTouch, insets] of GLASSES)
    for (const size of ['small', 'auto', 'large'] as const)
      for (const locale of LANGUAGES) {
        const where = `${width} × ${height}${insets === none ? '' : ' with a notch'}, ${size}, ${locale}`;
        ask({ width, height, insets, measure: measureOf(width, height, isTouch, size) }, locale, where);
      }
}
function everywhere(name: string, listFor: (locale: 'vi' | 'en', glass: Glass) => readonly Thing[], more = checked) {
  it(`${name}: nothing on another, nothing off the glass, everything large enough`, () => {
    const found: string[] = [];
    everyGlass((glass, locale, where) => {
      const placed = on(listFor(locale, glass), glass, locale);
      for (const fault of [...faults(placed, glass), ...more(placed)]) found.push(`${where}: ${fault}`);
    });
    expect(found).toEqual([]);
  });
}
const ON_HARBOUR = ['sail', 'before', 'after', 'shut', 'grade-easy', 'grade-middle', 'grade-hard'];
/** What stands on a plate is within it. */
function checked(placed: readonly Placed[]): string[] {
  const plate = placed.find(({ face }) => ['ending', 'harbour', 'scout'].includes(face.as));
  if (!plate) return [];
  const own = plate.face.as === 'scout' ? ['seen'] : plate.face.as === 'harbour' ? ON_HARBOUR : undefined;
  // Who stands on it is drawn after it.
  const under = placed.slice(0, placed.indexOf(plate)).filter(({ box }) => inside(box, plate.box));
  return [
    ...under.map(({ id }) => `${id} is drawn under the plate`),
    ...placed
      .filter(({ id, hit, place }) => {
        if (id === plate.id || place === 'ground') return false;
        return !own || own.includes(id) ? !inside(hit, plate.box) : !apart(hit, plate.box);
      })
      .map(({ id }) => `${id} is not where the plate is, or lies on it`),
  ];
}
const ids = (placed: readonly Placed[]) => placed.map(({ id }) => id);
const phone: Glass = { width: 360, height: 640, insets: none, measure: 1 };

describe('the title', () => {
  const land = 'Sông và ba cầu';
  for (const [name, does, note] of [
    ['with a game under way', 'on', false],
    ['with a game that could not go on', 'play', true],
    ['when all is won', 'again', false],
  ] as const)
    everywhere(name, (locale) =>
      title({ does, land, wave: 12, waves: 12, note: note ? copyFor(locale).dropped : '' }, copyFor(locale)),
    );

  it('says in the large button where one goes on', () => {
    const find = (does: 'on' | 'play') =>
      title({ does, land, wave: 4, waves: 8, note: '' }, copyFor('vi')).find(({ id }) => id === 'go')?.says;
    expect(find('on')).toBe('Chơi tiếp. Sông và ba cầu · đợt 4/8');
    expect(find('play')).toBe('Chơi. Sông và ba cầu');
  });
});

describe('the islands', () => {
  const renderer = { render: () => {}, clearDepth: () => {} } as unknown as WebGLRenderer;
  const pieces = standIns();
  vi.stubGlobal('document', { createElement: () => ({ getContext: () => null }) });
  const stock = createStock({ pieces: () => pieces, isFine: () => true, changed: () => {} });
  afterAll(() => void vi.unstubAllGlobals());
  const seaOf = (count: number) => {
    const levels = campaignOf(count, sketches());
    const shores = levels.map((land, i) => ({ land, isOpen: i < 5 }));
    return { levels, sea: createIslands(renderer, shores, { calm: true, stock, onSky: () => {} }) };
  };
  for (const count of [1, 2, 16]) {
    const { levels, sea } = seaOf(count);
    const list = (locale: 'vi' | 'en', glass: Glass, picked: number, isAsked: boolean, begun?: number) => {
      sea.resize(glass.width, glass.height, seaRoom(glass), glass.measure, standsUpright(glass.width, glass.height));
      sea.goTo(picked);
      const at = sea.places();
      const isles = levels.map(
        ({ text }, i): Isle => ({
          ...{ name: text?.name[locale], hint: text?.hint[locale] ?? '', isOpen: i < 5, at: at[i] },
          lamps: i < 5 ? (['held', 'whole', 'hard'] as const).slice(0, i % 4) : [],
        }),
      );
      const index = begun ?? (isAsked ? (picked + 1) % count : undefined);
      const under = index === undefined ? undefined : { index, wave: 3, waves: 8, grade: 'middle' as const };
      const note = isAsked ? copyFor(locale).saveFailed : '';
      // The longest that is said of any strength.
      const grade = 'hard';
      return islands({ isles, picked, under, isSure: isAsked, grade, beyond: at[count], note }, copyFor(locale));
    };
    for (const picked of new Set([0, 1, 7, count - 1].filter((index) => index < count)))
      for (const isAsked of [false, true])
        everywhere(`${count} of them, at number ${picked + 1}${isAsked ? ', with a question' : ''}`, (locale, glass) =>
          list(locale, glass, picked, isAsked),
        );
    it(`has one plate for all ${count}, so that what one presses stays under the finger`, () => {
      const found: string[] = [];
      everyGlass((glass, locale, where) => {
        const spots = levels.flatMap((_, picked) =>
          [false, true].map((isAsked) => {
            const placed = on(list(locale, glass, picked, isAsked, Math.min(5, count - 1)), glass, locale);
            const boxOf = (id: string) => placed.find((thing) => thing.id === id)?.hit;
            const row = boxOf('grade-easy') ?? boxOf('shut');
            const at = { ...row, w: undefined, h: undefined };
            return JSON.stringify([...['harbour', 'before', 'after', 'sail'].map(boxOf), at]);
          }),
        );
        if (new Set(spots).size > 1) found.push(where);
      });
      expect(found).toEqual([]);
    });
    it(`shows the names of ${count} where they are, and those of the neighbours`, () => {
      const wide = { width: 1280, height: 760, insets: none, measure: 1 };
      const low = { ...phone, width: 844, height: 390 };
      for (const glass of [phone, wide, low]) {
        const placed = on(list('vi', glass, Math.min(1, count - 1), false), glass);
        expect(ids(placed)).toEqual(expect.arrayContaining(levels.slice(0, 3).map((_, i) => `isle-${i}`)));
        // One whose name would lie over its land is there for the keys and the finger, but only upright.
        const quiet = placed.filter(({ isQuiet }) => isQuiet).map(({ id }) => id);
        expect(quiet).toEqual(glass === phone && count > 1 ? ['isle-0'] : []);
      }
    });
  }

  it('is spoken in whole sentences, also where the hint of an island is one', () => {
    const isles = [
      { name: 'Vịnh', hint: 'Một con đường.', lamps: ['held' as const], isOpen: true, at: { x: 0, y: 0 } },
    ];
    const list = islands(
      { isles, picked: 0, under: undefined, isSure: false, grade: 'middle', beyond: undefined, note: '' },
      copyFor('vi'),
    );
    expect(list.find(({ id }) => id === 'harbour')?.says).toMatch(/Vịnh\. Một con đường\. \S/);
  });

  it('tells what opens an island that is closed, and does not let one in', () => {
    const isles = ['Đảo nhỏ', 'Hồ giữa làng'].map((name, i) => ({
      ...{ name, hint: 'x', lamps: [], isOpen: i === 0, at: { x: 0, y: 0 } },
    }));
    const list = islands(
      { isles, picked: 1, under: undefined, isSure: false, grade: 'middle', beyond: undefined, note: '' },
      copyFor('vi'),
    );
    expect(list.find(({ id }) => id === 'harbour')?.says).toContain('Giữ được Đảo nhỏ thì mở.');
    expect(list.find(({ id }) => id === 'sail')?.press).toBe('off');
    expect(list.find(({ id }) => id === 'after')?.press).toBe('off');
    expect(list.find(({ id }) => id === 'before')?.press).toBe('on');
  });
});

const rows = (count: number): Thing[] =>
  Array.from({ length: count }, (_, i) => ({
    id: `more-${i}`,
    place: 'more',
    face: { as: 'words', text: `Cung ${i}`, line: 'nhiều nhất' },
    says: 'x',
  }));
const LOST: Ended = {
  ...{ isWon: false, lives: 0, wave: 12, waves: 12, lamps: [], towers: TOWERS, isLast: true, next: undefined },
  winnable: lampsAt('hard'),
  through: [
    { kind: 'shell', count: 12 },
    { kind: 'brute', count: 3 },
    { kind: 'runner', count: 20 },
  ],
};
const WON: Ended = {
  ...{ isWon: true, lives: 20, wave: 12, waves: 12, lamps: LAMPS, through: [], towers: TOWERS },
  winnable: lampsAt('hard'),
  ...{ isLast: false, next: { name: 'Sông và ba cầu', number: 6 } },
};

/** What the towers did in twelve waves: a good thing, and a chart of three kinds. */
const played = () => {
  const waves = Array.from({ length: 12 }, (_, i) => ({
    through: {},
    players: [{ dealt: { arrow: 900 * i + 9, cannon: 700 * i, frost: 400 * i }, felled: 9, held: 900, added: 90 }],
  }));
  return { ...newGame(FIRST_LEVEL), tally: { ...newTally(), waves } };
};
const figures = (locale: 'vi' | 'en') => chartsOf(played(), copyFor(locale));

describe('the end of a level', () => {
  for (const [name, ended] of Object.entries({
    won: WON,
    'won, where there is no third lamp': { ...WON, lamps: ['held', 'whole'], winnable: lampsAt('easy') },
    'won, and it was the last': { ...WON, lamps: ['held'], isLast: true, next: undefined },
    'won by other rules than the map has': { ...WON, lamps: [], free: RULES_WORDS.en.now, next: undefined },
    lost: LOST,
    'lost, and nobody knows to whom': { ...LOST, through: [] },
    'lost, with more to tell': { ...LOST, more: rows(4) },
    'won, with more to tell': { ...WON, more: rows(4) },
  } satisfies Record<string, Ended>))
    everywhere(
      name,
      (locale) => ending(ended, copyFor(locale)),
      (placed) => [
        ...checked(placed),
        // What there is no room for goes, but never what one can do, nor the one who cost most.
        ...['again', 'islands', ...(ended.next ? ['next'] : []), ...(ended.through[0] ? ['through-shell'] : [])]
          .filter((id) => !ids(placed).includes(id))
          .map((id) => `${id} is missing`),
      ],
    );

  for (const [name, ended] of Object.entries({ won: WON, lost: LOST }))
    everywhere(
      `${name}, with the figures`,
      (locale) => ending({ ...ended, more: figures(locale) }, copyFor(locale)),
      (placed) => [
        ...checked(placed),
        ...['again', 'islands', ...(ended.next ? ['next'] : [])]
          .filter((id) => !ids(placed).includes(id))
          .map((id) => `${id} is missing`),
        // Never smaller than one can read it.
        ...placed.flatMap(({ id, box }) => {
          const least = id.startsWith('chart-') ? LEAST.chart : id.startsWith('good-') ? LEAST.good : undefined;
          return least && (box.w < least.w || box.h < least.h) ? [`${id} is ${box.w} × ${box.h}`] : [];
        }),
      ],
    );

  it('shows the figures on the glasses people have, won and lost', () => {
    for (const [width, height, isTouch] of [
      [360, 640, true],
      [360, 780, true],
      [763, 412, true],
      [667, 320, true],
      [1440, 900, false],
    ] as const)
      for (const [name, ended] of Object.entries({ won: WON, lost: { ...LOST, through: LOST.through.slice(0, 1) } })) {
        const glass = { width, height, insets: none, measure: measureOf(width, height, isTouch, 'auto') };
        const seen = ids(on(ending({ ...ended, more: figures('vi') }, copyFor('vi')), glass));
        expect({ width, height, name, seen: seen.includes('chart-0') }).toEqual({ width, height, name, seen: true });
      }
  });

  it('leaves the figures out for who does not want to see what the towers do', () => {
    const state = { ...played(), phase: 'lost' as const, lives: 0, wave: 12 };
    const shown = (isCounted: boolean) =>
      ended({ levels: [FIRST_LEVEL], isAll: true, level: FIRST_LEVEL, state }, isCounted, copyFor('vi')).map(
        ({ id }) => id,
      );
    expect(shown(true)).toEqual(expect.arrayContaining(['good-0', 'chart-0']));
    expect(shown(false)).toEqual(shown(true).filter((id) => id !== 'good-0' && id !== 'chart-0'));
  });

  it('shows all of it on a small phone held upright', () => {
    expect(ids(on(ending(LOST, copyFor('vi')), phone))).toEqual(
      expect.arrayContaining(['through-shell', 'through-brute', 'through-runner', 'again', 'islands']),
    );
    expect(ids(on(ending(WON, copyFor('vi')), phone))).toEqual(
      expect.arrayContaining(['lamp-held', 'lamp-whole', 'next', 'again', 'islands']),
    );
  });

  it('gives the lamps their words, lit or not, and leads on only when it was won', () => {
    const list = ending({ ...WON, lamps: ['held'], winnable: lampsAt('middle') }, copyFor('vi'));
    expect(list.filter(({ place }) => place === 'middle').map(({ says }) => says)).toEqual([
      'Giữ được thành: đèn sáng',
      'Không mất mạng nào: đèn chưa sáng',
    ]);
    expect(list.find(({ id }) => id === 'next')?.says).toBe('Đảo tiếp theo. Sông và ba cầu');
    expect(ending(LOST, copyFor('vi')).some(({ id }) => id === 'next')).toBe(false);
  });

  it('blames nobody and counts no try', () => {
    for (const locale of LANGUAGES) {
      const said = ending(LOST, copyFor(locale))
        .map(({ says }) => says ?? '')
        .join(' ');
      expect(said).not.toMatch(/lần thứ|thua rồi|kém|thử lần|attempt|failed|your fault/i);
    }
  });
});

const coming = (['walker', 'runner', 'brute', 'shell'] as const).map((enemy) => ({ enemy, count: 24 }));
const SEEN: Seen = {
  ...{ lives: 20, gold: 12_345, wave: 29, waves: 40, phase: 'ready', speed: 1, hourOf: () => 'day' as const },
  ...{ coming, isStill: false, note: '', mapRatio: 1.4 },
  view: { isWhole: false, isNearest: false, hasHome: true, isSettled: false },
};

describe('the coming wave, told in full', () => {
  const list = (locale: 'vi' | 'en', towers = TOWERS) => [
    ...playing({ ...SEEN, isLooking: true }, copyFor(locale)),
    ...scouting(coming, 30, towers, copyFor(locale)),
  ];
  everywhere('with everyone', (locale) => list(locale));
  everywhere('with one kind', (locale) => [
    ...playing({ ...SEEN, isLooking: true }, copyFor(locale)),
    ...scouting(coming.slice(2, 3), 30, TOWERS, copyFor(locale)),
  ]);
  const boss = (locale: 'vi' | 'en', leader: EnemyKind) => {
    const all = [...coming.slice(0, 3), { enemy: leader, count: 1 }];
    const of = { hourOf: SEEN.hourOf, leaderOf: () => leader };
    return [
      ...playing({ ...SEEN, ...of, coming: all, isLooking: true }, copyFor(locale)),
      ...scouting(all, 30, TOWERS, copyFor(locale), of),
    ];
  };
  for (const leader of Object.keys(ENEMIES) as EnemyKind[])
    if (isBoss(leader)) everywhere(`with the ${leader}`, (locale) => boss(locale, leader));
  const nightfall = (wave: number) => (wave < 30 ? 'dusk' : 'night') as Hour;
  everywhere('with the night', (locale) => [
    ...playing({ ...SEEN, hourOf: nightfall, isLooking: true }, copyFor(locale)),
    ...scouting(coming, 30, TOWERS, copyFor(locale), { hourOf: nightfall }),
  ]);
  it('says so when night falls with it, on both plates, and not of the night that goes on', () => {
    const titles = (wave: number) =>
      [
        ...playing({ ...SEEN, wave: wave - 1, hourOf: nightfall }, copyFor('vi')),
        ...scouting(coming, wave, TOWERS, copyFor('vi'), { hourOf: nightfall }),
      ].flatMap(({ face }) => (face.as === 'coming' || face.as === 'scout' ? [face.title] : []));
    expect(titles(29)).toEqual(['Đợt 29', 'Đợt 29']);
    expect(titles(30)).toEqual(['Đợt 30 · đêm xuống', 'Đợt 30 · đêm xuống']);
    expect(titles(31)).toEqual(['Đợt 31', 'Đợt 31']);
  });
  it('has room for the name of such a wave on the small plate', () => {
    for (const locale of LANGUAGES)
      for (const [width, height, isTouch] of [
        [320, 568, true],
        [360, 780, true],
        [844, 390, true],
        [1440, 900, false],
      ] as const)
        for (const [many, of] of [
          [1, { hourOf: nightfall }],
          [4, { hourOf: nightfall }],
          [1, { leaderOf: () => 'mother' as const }],
          [4, { leaderOf: () => 'mother' as const }],
        ] as const) {
          const things = playing({ ...SEEN, coming: coming.slice(0, many), ...of }, copyFor(locale));
          const glass = { width, height, insets: none, measure: measureOf(width, height, isTouch, 'auto') };
          const plate = on(things, glass, locale).find(({ id }) => id === 'coming');
          if (plate?.face.as !== 'coming') throw new Error('no plate');
          const needs = 18 + widthOf(plate.face.title, FONTS.wave) + 24;
          expect(plate.face.title.split(' · ')).toHaveLength(2);
          expect({ width, many, fits: needs <= plate.box.w }).toEqual({ width, many, fits: true });
        }
  });
  const past = 'Đợt 29: tháp đánh 128k, không con nào lọt';
  const counted = (locale: 'vi' | 'en') =>
    list(locale).map((thing) => (thing.face.as === 'scout' ? { ...thing, face: { ...thing.face, past } } : thing));
  everywhere('with everyone, and what the last wave was', counted, (placed) => [
    ...checked(placed),
    ...(placed.find(({ id }) => id === 'scout')?.lines?.length ? [] : ['the last wave is not told']),
  ]);
  it('tells of the last wave without taking anything from those who come, on a phone on its side', () => {
    for (const locale of LANGUAGES)
      for (const [width, height] of [
        [740, 285],
        [667, 320],
        [763, 412],
        [844, 390],
      ] as const) {
        const glass = { width, height, insets: none, measure: measureOf(width, height, true, 'auto') };
        const [plain, told] = [list(locale), counted(locale)].map((things) =>
          on(things, glass, locale).find(({ id }) => id === 'scout'),
        );
        expect(told?.lines?.join(' ')).toBe(past);
        expect([told?.box, told?.cells]).toEqual([plain?.box, plain?.cells]);
      }
  });
  it('has room for that line on the small plate too, on phones held upright and on desks', () => {
    const line = 'Đợt 3: tháp đánh 360, không con nào lọt';
    for (const [width, height, isTouch] of [
      [360, 640, true],
      [360, 780, true],
      [1180, 820, true],
      [1280, 760, false],
      [1440, 900, false],
    ] as const) {
      const things = playing({ ...SEEN, coming: coming.slice(0, 2) }, copyFor('vi')).map((thing) =>
        thing.face.as === 'coming' ? { ...thing, face: { ...thing.face, past: line } } : thing,
      );
      const placed = on(things, { width, height, insets: none, measure: measureOf(width, height, isTouch, 'auto') });
      const isTold = placed.find(({ id }) => id === 'coming')?.row?.past !== undefined;
      expect({ width, height, isTold }).toEqual({ width, height, isTold: true });
    }
  });
  it('names each kind with its count, what it is good at and what stops it', () => {
    const [scout] = scouting(coming.slice(1, 3), 3, TOWERS, copyFor('vi'));
    expect(scout?.says).toMatchInlineSnapshot(
      `"Đợt 3. 24 Chạy nhanh. Nhanh, không sợ băng. Sợ Cung. 24 Khổng lồ. Rất trâu, lọt là mất 3 mạng. Sợ Băng đi với Pháo."`,
    );
  });
});

describe('a step of the lesson', () => {
  const seen = { ...SEEN, view: { ...SEEN.view, isWhole: true, isSettled: true, hasHome: false }, wave: 0 };
  const words = 'Chọn một tháp. Chạm lần đầu để xem, lần nữa để xây.';
  for (const by of ['wave', 'coming'])
    everywhere(`beside ${by}`, (locale) => [...playing(seen, copyFor(locale)), tip(words, { by })]);
  everywhere('beside the wave that brings the night', (locale) => [
    ...playing({ ...seen, hourOf: (wave) => (wave > 0 ? 'night' : 'dusk') }, copyFor(locale)),
    tip(JOURNEY_WORDS[locale].lesson.dark, { by: 'coming' }),
  ]);
  for (const step of ['gates', 'poison', 'runs'] as const)
    everywhere(`beside the wave, of ${step}`, (locale) => [
      ...playing(seen, copyFor(locale)),
      tip(JOURNEY_WORDS[locale].lesson[step], { by: 'coming' }),
    ]);
  everywhere('beside what leads to the whole land', (locale) => [
    ...playing({ ...seen, view: SEEN.view }, copyFor(locale)),
    tip(JOURNEY_WORDS[locale].lesson.large, { by: 'whole' }),
  ]);
  for (const [across, down] of [
    [0.5, 0.45],
    [0.1, 0.3],
    [0.9, 0.55],
    [0.5, 2],
  ] as const)
    everywhere(`at ${across} × ${down} of the glass`, (locale, { width, height }) => [
      ...playing(seen, copyFor(locale)),
      tip(words, { at: { x: across * width, y: down * height } }),
    ]);

  it('stands right over the wave it speaks of on phones held upright, with shorter lines beside the small map', () => {
    for (const locale of LANGUAGES)
      for (const step of ['gates', 'dark', 'poison', 'runs'] as const)
        for (const height of [640, 740, 800]) {
          const glass = { width: 360, height, insets: none, measure: measureOf(360, height, true, 'auto') };
          const beside = playing({ ...seen, view: SEEN.view }, copyFor(locale));
          const placed = on([...beside, tip(JOURNEY_WORDS[locale].lesson[step], { by: 'coming' })], glass, locale);
          const [it, wave] = ['tip', 'coming'].map((id) => placed.find((thing) => thing.id === id)?.box);
          const air = (wave?.y ?? 0) - (it?.y ?? 0) - (it?.h ?? 0);
          expect({ locale, step, height, isNear: air > 0 && air < 20 }).toEqual({ locale, step, height, isNear: true });
        }
  });
  /** Where a box of this size has room on the glass, with a little air about it: tried in small steps. */
  function roomFor({ w, h }: Box, others: readonly Box[], { width, height, insets, measure }: Glass): Box | undefined {
    const [right, bottom] = [(width - insets.right) / measure - 8, (height - insets.bottom) / measure - 8];
    for (let x = insets.left / measure + 8; x + w <= right; x += 6)
      for (let y = insets.top / measure + 8; y + h <= bottom; y += 6)
        if (others.every((one) => apart({ x: x - 8, y: y - 8, w: w + 16, h: h + 16 }, one))) return { x, y, w, h };
    return undefined;
  }
  it('keeps off the keep wherever that is, as long as there is room elsewhere, and takes nothing away for it', () => {
    const { gates, large, runs, horn, raise } = JOURNEY_WORDS.vi.lesson;
    const found: string[] = [];
    everyGlass((glass, locale, where) => {
      if (locale !== 'vi') return;
      const { width, height, measure } = glass;
      const beside = playing({ ...seen, view: SEEN.view }, copyFor(locale));
      for (const [says, of] of [
        ...[gates, runs].map((line) => [line, { by: 'coming' }] as const),
        [large, { by: 'whole' }],
        [horn, { by: 'wave' }],
        [raise, { at: { x: width * 0.5, y: height * 0.5 } }],
      ] as const)
        for (let i = 0; i < 25; i++) {
          // As large as it is where one can choose a cell.
          const [x, y] = [width * (0.1 + 0.2 * (i % 5)), height * (0.1 + 0.2 * Math.floor(i / 5))];
          const off = { x, top: y - 50 * measure, low: y + 30 * measure, half: 28 * measure };
          const keep = { x: x / measure - 28, y: y / measure - 50, w: 56, h: 80 };
          const placed = on([...beside, tip(says, { ...of, off })], glass, locale);
          const it = `${where}, keep ${i}, "${says}"`;
          const bare = on([...beside, tip(says, of)], glass, locale);
          if (placed.length < bare.length) found.push(`${it}: something is gone`);
          const box = placed.find(({ id }) => id === 'tip')?.box;
          // On some glasses what it speaks of has no room, and then it says nothing.
          if (!box || apart(box, keep)) continue;
          const others = [keep, ...placed.flatMap(({ id, hit }) => (id === 'tip' ? [] : [hit]))];
          const room = roomFor(box, others, glass);
          if (room) found.push(`${it}: there is room at ${room.x} × ${room.y}`);
        }
    });
    expect(found.slice(0, 10)).toEqual([]);
  });
});

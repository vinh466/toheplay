// The words of the figures: what one's towers did (hud/figures.ts, hud/charts.ts). They come with them, after the first
// picture.
import type { Locale } from '@toheplay/game-sdk';

const vi = {
  /** After a number: damage a second. */
  each: '/giây',
  meter: (count: string) => `Tháp của bạn đánh ${count} mỗi giây`,
  dealt: (wave: number, count: string) => `Đợt ${wave}: tháp của bạn đánh ${count}`,
  open: 'Xem từng tháp',
  close: 'Thu lại',
  during: (wave: number) => `Trong đợt ${wave}`,
  row: (name: string, count: string) => `${name}: ${count}. Tới tháp này.`,
  /** On the card. `isHelping`: with what its ice lets others deal. */
  now: (count: string, isHelping: boolean) => `Đang đánh ${count}/giây${isHelping ? ', cả nhờ băng' : ''}`,
  last: (count: string, isHelping: boolean) => `Đợt rồi đánh ${count}${isHelping ? ', cả nhờ băng' : ''}`,
  did: { plain: 'Tháp này đã đánh:', helping: 'Đã đánh, tính cả phần băng giúp tháp khác:' },
  fact: {
    now: 'Mỗi giây',
    wave: (isOn: boolean): string => (isOn ? 'Đợt này' : 'Đợt vừa rồi'),
    all: 'Cả ván',
    felled: 'Đã hạ',
    count: (count: string) => `${count} con`,
    held: 'Giữ chậm',
    seconds: (count: string) => `${count} giây`,
    added: 'Nhờ băng',
  },
  past: (wave: number, count: string, through: number) =>
    `Đợt ${wave}: tháp đánh ${count}, ${through === 0 ? 'không con nào lọt' : `lọt ${through} con`}`,
  chart: {
    title: 'Sát thương qua từng đợt',
    wave: 'Đợt',
    /** Read aloud: what the picture shows. */
    says: (wave: number, parts: string) => `Đợt ${wave}: ${parts}`,
    felled: 'Đã hạ',
    held: 'Giữ chậm',
    added: 'Nhờ băng',
    best: (wave: number) => `Đợt ${wave} đánh nhiều nhất`,
  },
};

export type FiguresWords = typeof vi;

const en: FiguresWords = {
  each: '/s',
  meter: (count) => `Your towers deal ${count} a second`,
  dealt: (wave, count) => `Wave ${wave}: your towers dealt ${count}`,
  open: 'See each tower',
  close: 'Fold',
  during: (wave) => `In wave ${wave}`,
  row: (name, count) => `${name}: ${count}. Go to this tower.`,
  now: (count, isHelping) => `Deals ${count} a second${isHelping ? ', by its ice too' : ''}`,
  last: (count, isHelping) => `Dealt ${count} last wave${isHelping ? ', by its ice too' : ''}`,
  did: { plain: 'This tower dealt:', helping: 'Dealt, with what its ice added for others:' },
  fact: {
    now: 'A second',
    wave: (isOn) => (isOn ? 'This wave' : 'Last wave'),
    all: 'This game',
    felled: 'Felled',
    count: (count) => count,
    held: 'Slowed',
    seconds: (count) => `${count} s`,
    added: 'By its ice',
  },
  past: (wave, count, through) =>
    `Wave ${wave}: towers dealt ${count}, ${through === 0 ? 'nobody got through' : `${through} got through`}`,
  chart: {
    title: 'Damage, wave by wave',
    wave: 'Wave',
    says: (wave, parts) => `Wave ${wave}: ${parts}`,
    felled: 'Felled',
    held: 'Slowed',
    added: 'By its ice',
    best: (wave) => `Most in wave ${wave}`,
  },
};

export const FIGURES_WORDS: Readonly<Record<Locale, FiguresWords>> = { vi, en };

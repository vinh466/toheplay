// Sổ Tay Khối: 20 cards and 11 badges that every way of playing fills. Recognition only: nothing to spend, nothing that
// runs out, nothing that changes a rule (packet tap-merge-modes, D5). v1's content (its src/content/album.ts), with the
// words brought to the look's voice.
import type { Exponent } from '../rules/index.ts';
import { bestMonth, type Day } from './daily.ts';

interface Words<T> {
  readonly vi: T;
  readonly en: T;
}

/** A card opens the first time its block is on the board. */
export interface Card extends Words<{ readonly name: string; readonly fact: string }> {
  readonly exp: Exponent;
}

/** 2 to 1M. */
export const CARDS: readonly Card[] = [
  { exp: 1, vi: { name: 'Hạt mầm', fact: '2 × 2 = 4' }, en: { name: 'Seed', fact: '2 × 2 = 4' } },
  { exp: 2, vi: { name: 'Chồi non', fact: '4 là 2²' }, en: { name: 'Sprout', fact: '4 is 2²' } },
  { exp: 3, vi: { name: 'Lá nhỏ', fact: '8 = 2 × 2 × 2' }, en: { name: 'Little leaf', fact: '8 = 2 × 2 × 2' } },
  { exp: 4, vi: { name: 'Lá xanh', fact: '16 = 4 × 4' }, en: { name: 'Green leaf', fact: '16 = 4 × 4' } },
  { exp: 5, vi: { name: 'Nụ hoa', fact: '32 = 16 × 2' }, en: { name: 'Bud', fact: '32 = 16 × 2' } },
  { exp: 6, vi: { name: 'Hoa đầu tiên', fact: '64 = 8 × 8' }, en: { name: 'First flower', fact: '64 = 8 × 8' } },
  { exp: 7, vi: { name: 'Quả xanh', fact: '128 = 64 × 2' }, en: { name: 'Green fruit', fact: '128 = 64 × 2' } },
  { exp: 8, vi: { name: 'Quả chín', fact: '256 = 16 × 16' }, en: { name: 'Ripe fruit', fact: '256 = 16 × 16' } },
  { exp: 9, vi: { name: 'Đèn lồng', fact: '512 = 2⁹' }, en: { name: 'Lantern', fact: '512 = 2⁹' } },
  { exp: 10, vi: { name: 'Ngôi sao nhỏ', fact: '1K = 1 024' }, en: { name: 'Little star', fact: '1K = 1,024' } },
  { exp: 11, vi: { name: 'Mặt trăng', fact: '2K = 2 048' }, en: { name: 'Moon', fact: '2K = 2,048' } },
  { exp: 12, vi: { name: 'Mặt trời', fact: '4K = 4 096' }, en: { name: 'Sun', fact: '4K = 4,096' } },
  { exp: 13, vi: { name: 'Đám mây', fact: '8K = 8 192' }, en: { name: 'Cloud', fact: '8K = 8,192' } },
  { exp: 14, vi: { name: 'Ngọn núi', fact: '16K = 16 384' }, en: { name: 'Mountain', fact: '16K = 16,384' } },
  { exp: 15, vi: { name: 'Hồ nước', fact: '32K = 32 768' }, en: { name: 'Lake', fact: '32K = 32,768' } },
  { exp: 16, vi: { name: 'Cánh đồng', fact: '64K = 65 536' }, en: { name: 'Field', fact: '64K = 65,536' } },
  { exp: 17, vi: { name: 'Rừng xanh', fact: '128K = 131 072' }, en: { name: 'Forest', fact: '128K = 131,072' } },
  { exp: 18, vi: { name: 'Biển lớn', fact: '256K = 262 144' }, en: { name: 'Sea', fact: '256K = 262,144' } },
  { exp: 19, vi: { name: 'Bầu trời', fact: '512K = 524 288' }, en: { name: 'Sky', fact: '512K = 524,288' } },
  { exp: 20, vi: { name: 'Vũ trụ', fact: '1M = 1 048 576' }, en: { name: 'Universe', fact: '1M = 1,048,576' } },
];

/** What the badges look at, all of it in the save. */
export interface Feats {
  /** The best score of Vô Tận, and how many of its games were started. */
  readonly best: number;
  readonly classicGames: number;
  /** The most blocks gathered in one tap, the tapped one included, as the board says it: "Gom 9!". */
  readonly biggestGather: number;
  readonly noShuffleLevels: number;
  /** Stars by level, and by day. */
  readonly levels: Readonly<Record<string, number>>;
  readonly days: Readonly<Record<Day, number>>;
  readonly cards: number;
}

export interface Badge extends Words<{ readonly title: string; readonly how: string }> {
  readonly id: string;
  earned(feats: Feats): boolean;
}

export const BADGES: readonly Badge[] = [
  {
    id: 'tap-9',
    vi: { title: 'Tay to', how: 'Gom 9 khối trong một lần chạm.' },
    en: { title: 'Big hand', how: 'Gather 9 blocks in one tap.' },
    earned: ({ biggestGather }) => biggestGather >= 9,
  },
  {
    id: 'tap-20',
    vi: { title: 'Gom cả vườn', how: 'Gom 20 khối trong một lần chạm.' },
    en: { title: 'Whole garden', how: 'Gather 20 blocks in one tap.' },
    earned: ({ biggestGather }) => biggestGather >= 20,
  },
  {
    id: 'classic-10',
    vi: { title: 'Bền bỉ', how: 'Chơi 10 ván Vô Tận.' },
    en: { title: 'Steady', how: 'Play 10 Endless games.' },
    earned: ({ classicGames }) => classicGames >= 10,
  },
  {
    id: 'classic-1m',
    vi: { title: 'Một triệu', how: 'Đạt 1 000 000 điểm trong Vô Tận.' },
    en: { title: 'One million', how: 'Score 1 000 000 in Endless.' },
    earned: ({ best }) => best >= 1_000_000,
  },
  {
    id: 'chapter-1',
    vi: { title: 'Người mở đường', how: 'Xong 6 màn của chặng Mầm.' },
    en: { title: 'Pathfinder', how: 'Finish 6 levels of the Sprout chapter.' },
    earned: ({ levels }) => Object.keys(levels).filter((id) => id.startsWith('c1-')).length >= 6,
  },
  {
    id: 'three-stars-5',
    vi: { title: 'Ba sao', how: 'Được 3 sao ở 5 màn.' },
    en: { title: 'Three stars', how: 'Earn 3 stars on 5 levels.' },
    earned: ({ levels }) => Object.values(levels).filter((stars) => stars === 3).length >= 5,
  },
  {
    id: 'no-shuffle',
    vi: { title: 'Không cần xáo', how: 'Xong một màn mà không xáo trộn.' },
    en: { title: 'No shuffle', how: 'Finish a level without a shuffle.' },
    earned: ({ noShuffleLevels }) => noShuffleLevels >= 1,
  },
  {
    id: 'daily-7',
    vi: { title: 'Quen mặt', how: 'Đóng dấu 7 ngày, không cần liền nhau.' },
    en: { title: 'A regular', how: 'Stamp 7 days, in a row or not.' },
    earned: ({ days }) => Object.keys(days).length >= 7,
  },
  {
    id: 'daily-month-20',
    vi: { title: 'Tháng tròn', how: 'Đóng dấu 20 ngày trong một tháng.' },
    en: { title: 'Full month', how: 'Stamp 20 days in one month.' },
    earned: ({ days }) => bestMonth(Object.keys(days)) >= 20,
  },
  {
    id: 'cards-10',
    vi: { title: 'Sưu tầm', how: 'Mở 10 thẻ trong Sổ Tay.' },
    en: { title: 'Collector', how: 'Open 10 cards of the notebook.' },
    earned: ({ cards }) => cards >= 10,
  },
  {
    id: 'cards-20',
    vi: { title: 'Vườn nở', how: 'Mở đủ 20 thẻ.' },
    en: { title: 'Garden in bloom', how: 'Open all 20 cards.' },
    earned: ({ cards }) => cards >= 20,
  },
];

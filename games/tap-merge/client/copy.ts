// Every word of the game, in both languages (docs/architecture/look.md §1). `en` must have what `vi` has.
import type { Locale } from '@toheplay/game-sdk';
import type { PaletteId } from './palette.ts';

const vi = {
  score: 'Điểm',
  best: 'Kỷ lục',
  board: 'Bàn chơi. Dùng phím mũi tên để chọn khối, Enter để ghép.',

  goal: 'Mục tiêu',
  goalThen: 'tạm biệt',
  goalLabel: (target: string, retired: string) => `Mục tiêu: ghép ra khối ${target}, khối ${retired} sẽ rời bàn.`,
  learnTap: 'Chạm một khối có khối giống nó ở cạnh.',
  learnGather: 'Cả chùm nhập làm một. Gom càng nhiều, số càng to.',

  shuffle: 'Xáo trộn',
  shuffleNow: 'Chạm để xáo!',
  shuffleLabel: (left: number) => `Xáo trộn, còn ${left} lượt`,
  shuffleLater: 'Để dành lượt xáo cho lúc không còn khối nào ghép được.',

  gathered: (count: number) => `Gom ${count}!`,
  newTop: (value: string) => `Khối mới: ${value}!`,
  earned: '+1 lượt xáo',
  farewell: (values: string[]) => `Tạm biệt khối ${values.join(' và ')}!`,
  passedBest: 'Vượt kỷ lục!',
  stuck: 'Không còn khối nào ghép được. Xáo trộn đi.',

  options: 'Tuỳ chọn',
  resume: 'Chơi tiếp',
  newGame: 'Ván mới',
  colours: 'Màu khối',
  howTo: 'Cách chơi',
  done: 'Xong',
  howToSteps: [
    'Chạm một khối. Mọi khối giống nó nối liền nhau, kể cả chéo, nhập vào nó.',
    'Gom càng nhiều, số càng to: 2 khối thành gấp đôi, 3 khối đã thành gấp bốn.',
    'Ghép ra khối mục tiêu (4K, 16K…) thì khối nhỏ nhất rời bàn và cộng điểm.',
    'Hết khối ghép được thì xáo trộn. Mỗi khối lớn mới cho thêm một lượt.',
  ],

  restartTitle: 'Bỏ ván này?',
  restartBody: 'Bàn đang chơi sẽ mất. Kỷ lục vẫn giữ.',
  restart: 'Chơi ván mới',
  back: 'Quay lại',

  over: 'Hết nước đi rồi!',
  record: 'Kỷ lục mới!',
  largest: 'Khối lớn nhất',
  again: 'Chơi ván nữa',

  saveFailed: 'Chưa lưu được nước vừa rồi.',
  noHub: 'Mở trò này từ Tò He nhé.',
  timeout: 'Chưa nối được với Tò He.',
  broken: 'Trò này bị lỗi, chưa chạy được.',

  palettes: {
    sunset: 'Hoàng hôn',
    bold: 'Tương phản mạnh',
    pastel: 'Kẹo pastel',
    neon: 'Neon',
    colorblind: 'Dễ phân biệt',
  } satisfies Record<PaletteId, string>,
};

export type Copy = typeof vi;

const en: Copy = {
  score: 'Score',
  best: 'Best',
  board: 'The board. Arrow keys choose a block, Enter merges it.',

  goal: 'Goal',
  goalThen: 'goodbye',
  goalLabel: (target, retired) => `Goal: make a ${target}, then the ${retired} blocks leave the board.`,
  learnTap: 'Tap a block that touches one like it.',
  learnGather: 'The whole bunch becomes one. Gather more, get bigger numbers.',

  shuffle: 'Shuffle',
  shuffleNow: 'Tap to shuffle!',
  shuffleLabel: (left) => `Shuffle, ${left} left`,
  shuffleLater: 'Keep the shuffle for when no block can merge.',

  gathered: (count) => `${count} at once!`,
  newTop: (value) => `New block: ${value}!`,
  earned: '+1 shuffle',
  farewell: (values) => `Goodbye ${values.join(' and ')}!`,
  passedBest: 'New best!',
  stuck: 'No block can merge. Shuffle them.',

  options: 'Options',
  resume: 'Keep playing',
  newGame: 'New game',
  colours: 'Block colours',
  howTo: 'How to play',
  done: 'Done',
  howToSteps: [
    'Tap a block. Every block like it that is connected, diagonals too, merges into it.',
    'Gather more, get bigger numbers: 2 blocks double it, 3 already make it four times as big.',
    'Make the goal block (4K, 16K…) and the smallest blocks leave the board, with points.',
    'When nothing can merge, shuffle. Every new largest block brings one more.',
  ],

  restartTitle: 'Leave this game?',
  restartBody: 'This board will be lost. Your best stays.',
  restart: 'Start a new game',
  back: 'Back',

  over: 'No moves left!',
  record: 'New best!',
  largest: 'Largest block',
  again: 'Play again',

  saveFailed: 'The last move is not saved yet.',
  noHub: 'Open this game from Tò He.',
  timeout: 'Could not connect to Tò He.',
  broken: 'This game is broken and cannot start.',

  palettes: {
    sunset: 'Sunset',
    bold: 'High contrast',
    pastel: 'Pastel candy',
    neon: 'Neon',
    colorblind: 'Easy to tell apart',
  },
};

export const copyFor = (locale: Locale): Copy => (locale === 'vi' ? vi : en);

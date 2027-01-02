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
  /** The other language, in its own words. */
  otherLanguage: 'English',
  resume: 'Chơi tiếp',
  mainMenu: 'Menu chính',
  soundOff: 'Tắt tiếng',
  soundOn: 'Bật tiếng',
  invite: 'Mời bạn',
  leave: 'Rời trò chơi',
  mode: 'Kiểu chơi',
  changeMode: 'Đổi kiểu chơi',
  modes: { classic: 'Vô Tận', journey: 'Hành Trình', daily: 'Mỗi Ngày' },
  modeHints: {
    classic: 'Chơi mãi, không hết giờ.',
    journey: '24 màn ngắn, mỗi màn một khối cần làm ra.',
    daily: 'Mỗi hôm một bàn, ai cũng như ai. Có khối 1K khi đi hết 120 nước là đóng dấu.',
  },
  play: 'Chơi',
  playing: (score: string) => `Đang chơi, ${score} điểm.`,
  bestLine: (score: string) => `Kỷ lục ${score} điểm.`,

  level: (chapter: number, index: number) => `Chặng ${chapter}, màn ${index}`,
  chapter: (number: number, name: string) => `Chặng ${number}: ${name}`,
  chapterLocked: (levels: number) => `Mở khi xong ${levels} màn của chặng trước.`,
  playingLevel: (chapter: number, index: number, moves: number) =>
    `Đang chơi chặng ${chapter}, màn ${index}. Nước ${moves}.`,
  starsOf: (stars: number, all: number) => `${stars}/${all} sao.`,
  stars: (count: number) => `${count} sao`,
  playNextLevel: 'Chơi màn tiếp',
  chooseLevel: 'Chọn màn',
  playLevel: 'Chơi màn này',
  replayLevel: 'Chơi lại màn này',
  levelGoal: 'Làm ra',
  levelPar: (three: number, two: number) => `3 sao trong ${three} nước, 2 sao trong ${two} nước.`,
  levelBusy: (chapter: number, index: number) =>
    `Chặng ${chapter}, màn ${index} đang chơi dở sẽ mất. Sao đã có vẫn giữ.`,
  levelCheer: (index: number) => `Xong màn ${index}!`,
  levelDone: (chapter: number, index: number) => `Xong chặng ${chapter}, màn ${index}!`,
  levelStuck: 'Hết nước đi rồi, thử lại nhé!',
  nextLevel: 'Màn tiếp theo',

  moves: (moves: number, of: number | null) => (of === null ? `Nước ${moves}` : `Nước ${moves}/${of}`),
  journeyLabel: (target: string, moves: string, stars: number) =>
    `Mục tiêu: làm ra khối ${target}. ${moves}, còn được ${stars} sao.`,
  dailyLabel: (moves: string, next: string | null) =>
    next === null ? `${moves}. Đủ 3 sao, đi hết nước là đóng dấu.` : `${moves}. Làm ra khối ${next} để thêm sao.`,

  dailyStar: (stars: number) => `Được ${stars} sao. Đi hết 120 nước là đóng dấu.`,
  dailyFresh: 'Hôm nay chưa có dấu.',
  dailyOld: (day: string) => `Bàn ngày ${day} đang chơi dở sẽ mất.`,
  dailyStamped: (stars: number) => `Hôm nay: ${stars} sao.`,
  dailyPlay: 'Chơi hôm nay',
  dailyAgain: 'Chơi lại',
  dailyDone: 'Đã đóng dấu!',
  dailyMissed: 'Hết 120 nước rồi!',
  dailyMissedHint: 'Làm ra khối 1K là có dấu. Thử lại bao nhiêu lần cũng được.',
  calendar: 'Lịch',
  calendarNote: 'Bỏ một ngày không mất gì.',
  day: (day: string, stars: number) => (stars > 0 ? `${day}: ${stars} sao` : `${day}: chưa có dấu`),
  daysStamped: (count: number) => `Đã đóng dấu ${count} ngày.`,

  notebook: 'Sổ Tay Khối',
  notebookHint: 'Khối nào có mặt trên bàn thì thẻ của nó mở, chơi kiểu nào cũng tính.',
  cardLocked: (value: string) => `Mở khi khối ${value} có mặt trên bàn.`,
  cardFacts: (first: string, made: number) => `Gặp lần đầu ngày ${first}. Đã làm ra ${made} lần.`,
  badges: 'Huy hiệu',
  badgeEarned: 'Đã có',
  newCards: 'Thẻ mới',
  newBadge: (title: string) => `Huy hiệu mới: ${title}`,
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
  restartBody: 'Bàn đang chơi sẽ mất. Kỷ lục, sao và dấu vẫn giữ.',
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

const enStars = (count: number) => (count === 1 ? '1 star' : `${count} stars`);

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
  otherLanguage: 'Tiếng Việt',
  resume: 'Keep playing',
  mainMenu: 'Main menu',
  soundOff: 'Sound off',
  soundOn: 'Sound on',
  invite: 'Invite a friend',
  leave: 'Leave the game',
  mode: 'Way of playing',
  changeMode: 'Play another way',
  modes: { classic: 'Endless', journey: 'Journey', daily: 'Daily' },
  modeHints: {
    classic: 'Play on and on, no clock.',
    journey: '24 short levels, each with a block to make.',
    daily: 'One board a day, the same for everyone. A 1K block after 120 taps earns the stamp.',
  },
  play: 'Play',
  playing: (score) => `In play, ${score} points.`,
  bestLine: (score) => `Best: ${score} points.`,

  level: (chapter, index) => `Chapter ${chapter}, level ${index}`,
  chapter: (number, name) => `Chapter ${number}: ${name}`,
  chapterLocked: (levels) => `Opens after ${levels} levels of the chapter before.`,
  playingLevel: (chapter, index, moves) => `Playing chapter ${chapter}, level ${index}. Tap ${moves}.`,
  starsOf: (stars, all) => `${stars}/${all} stars.`,
  stars: (count) => enStars(count),
  playNextLevel: 'Play the next level',
  chooseLevel: 'Choose a level',
  playLevel: 'Play this level',
  replayLevel: 'Play this level again',
  levelGoal: 'Make',
  levelPar: (three, two) => `3 stars within ${three} taps, 2 stars within ${two}.`,
  levelBusy: (chapter, index) =>
    `Chapter ${chapter}, level ${index} is still in play and will be lost. Your stars stay.`,
  levelCheer: (index) => `Level ${index} done!`,
  levelDone: (chapter, index) => `Chapter ${chapter}, level ${index} done!`,
  levelStuck: 'No moves left. Try again!',
  nextLevel: 'Next level',

  moves: (moves, of) => (of === null ? `Tap ${moves}` : `Tap ${moves}/${of}`),
  journeyLabel: (target, moves, stars) => `Goal: make a ${target}. ${moves}, ${enStars(stars)} still possible.`,
  dailyLabel: (moves, next) =>
    next === null
      ? `${moves}. All 3 stars: use every tap for the stamp.`
      : `${moves}. Make a ${next} for one more star.`,

  dailyStar: (stars) => `${enStars(stars)}. Use all 120 taps for the stamp.`,
  dailyFresh: 'No stamp yet today.',
  dailyOld: (day) => `The board of ${day}, still in play, will be lost.`,
  dailyStamped: (stars) => `Today: ${enStars(stars)}.`,
  dailyPlay: "Play today's board",
  dailyAgain: 'Play again',
  dailyDone: 'Stamped!',
  dailyMissed: 'All 120 taps used!',
  dailyMissedHint: 'A 1K block earns the stamp. Try as often as you like.',
  calendar: 'Calendar',
  calendarNote: 'Skipping a day costs nothing.',
  day: (day, stars) => (stars > 0 ? `${day}: ${enStars(stars)}` : `${day}: no stamp`),
  daysStamped: (count) => (count === 1 ? '1 day stamped.' : `${count} days stamped.`),

  notebook: 'Block notebook',
  notebookHint: 'A card opens when its block is on the board, whichever way you play.',
  cardLocked: (value) => `Opens when a ${value} is on the board.`,
  cardFacts: (first, made) => `First met on ${first}. Made ${made === 1 ? 'once' : `${made} times`}.`,
  badges: 'Badges',
  badgeEarned: 'Earned',
  newCards: 'New cards',
  newBadge: (title) => `New badge: ${title}`,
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
  restartBody: 'This board will be lost. Your best, stars and stamps stay.',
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

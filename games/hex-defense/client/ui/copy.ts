// The game's words (look §1), in Vietnamese and English.
import type { Locale } from '@toheplay/game-sdk';
import type { EnemyKind, TowerKind } from '../../content/units.ts';
import type { SettingId, ValueOf } from '../settings/list.ts';

/** The words of every setting and of every option it has. */
type SettingWords = {
  readonly [Id in SettingId]: {
    readonly name: string;
    readonly about: string;
    readonly options: Readonly<Record<ValueOf<Id>, string>>;
  };
};

const vi = {
  gold: 'Vàng',
  wave: 'Đợt',
  counts: (lives: number, gold: number) => `${lives} mạng, ${gold} vàng`,
  waveOf: (wave: number, waves: number) => `Đợt ${wave} trên ${waves}`,
  enemies: { walker: 'Lính', runner: 'Chạy nhanh', brute: 'Khổng lồ', shell: 'Mai cứng' } satisfies Record<
    EnemyKind,
    string
  >,
  horn: 'Thổi tù và',
  start: (wave: number) => `Thổi tù và, bắt đầu đợt ${wave}`,
  waveOn: (wave: number) => `Đợt ${wave} đang tới. Vẫn xây thêm được.`,
  speed: 'Tốc độ',
  pickCell: 'Chạm một ô cỏ để xây tháp.',
  towers: { arrow: 'Cung', cannon: 'Pháo', frost: 'Băng' } satisfies Record<TowerKind, string>,
  about: {
    arrow: 'Bắn nhanh, từng con một.',
    cannon: 'Bắn chậm, trúng cả nhóm, đau hơn khi quái bị băng.',
    frost: 'Làm chậm cả nhóm, trừ quái chạy nhanh.',
  } satisfies Record<TowerKind, string>,
  level: (name: string, level: number) => `${name}, cấp ${level}`,
  upgrade: 'Nâng cấp',
  highest: 'Cấp cao nhất',
  sell: 'Bán',
  close: 'Đóng',
  cleared: (wave: number) => `Qua đợt ${wave}.`,
  won: 'Giữ được thành!',
  wonLine: (lives: number) => `Còn ${lives} mạng sau mười đợt.`,
  lost: 'Thành bị phá.',
  lostLine: (wave: number) => `Dừng ở đợt ${wave}.`,
  again: 'Chơi ván mới',
  board:
    'Bản đồ. Phím mũi tên để chọn ô, W A S D để đi, cộng và trừ để lại gần hay ra xa, 0 để xem cả bản đồ, H để về thành.',
  look: { nearer: 'Lại gần', farther: 'Ra xa', whole: 'Cả bản đồ', home: 'Về thành', danger: 'Giặc sát thành' },
  cell: { grass: 'Ô cỏ', road: 'Đường đi', tree: 'Cây', rock: 'Đá', river: 'Sông' },
  saveFailed: 'Chưa lưu được ván này.',
  dropped: 'Luật chơi vừa đổi nên ván cũ không chơi tiếp được. Đây là ván mới.',
  slowed: 'Đang xem nên giặc đi chậm lại',
  more: 'Xem thêm',
  pause: {
    open: 'Tạm dừng',
    title: 'Tạm dừng',
    hint: 'Chạm ra ngoài để nhìn map.',
    aside: 'Nhìn map, vẫn tạm dừng',
    still: 'Đang tạm dừng: vẫn nhìn và xây được',
    on: 'Tiếp tục',
    again: 'Chơi lại',
    sure: 'Bỏ ván này?',
    leave: 'Rời game',
    loud: 'Tiếng: bật',
    muted: 'Tiếng: tắt',
  },
  settings: {
    title: 'Cài đặt',
    scope: 'Áp dụng cho',
    scopeLine: 'Những gì bạn đổi từ đây.',
    all: 'Mọi map',
    map: 'Map này',
    own: 'Chỉ cho map này.',
    missing: 'Chưa tải được cài đặt. Có mạng thì thử lại nhé.',
    back: 'Về như cũ',
    reach: 'Mọi map, cả điện thoại và máy tính.',
    do: 'Đặt lại',
    list: {
      palette: {
        name: 'Tông màu',
        about: 'Màu của nút và bảng.',
        options: { milk: 'Sữa', night: 'Kính đêm', candy: 'Kẹo' },
      },
      size: {
        name: 'Cỡ nút và chữ',
        about: 'Điện thoại và máy tính nhớ riêng.',
        options: { small: 'Nhỏ', auto: 'Tự động', large: 'Lớn' },
      },
      reading: {
        name: 'Đọc thì giặc chậm',
        about: 'Khi đang chọn một ô giữa đợt.',
        options: { slow: 'Có', same: 'Không' },
      },
      picture: {
        name: 'Hình',
        about: 'Nhẹ: bỏ bóng đổ, cho máy yếu.',
        options: { fine: 'Đẹp', simple: 'Nhẹ' },
      },
    } satisfies SettingWords as SettingWords,
  },
  noGraphics: 'Máy này chưa vẽ được hình 3D. Thử một trình duyệt khác.',
  noHub: 'Hãy mở trò chơi này từ Tò He.',
  timeout: 'Không kết nối được với Tò He.',
  broken: 'Trò chơi này bị lỗi, không chạy được.',
};

export type Copy = typeof vi;

const en: Copy = {
  gold: 'Gold',
  wave: 'Wave',
  counts: (lives, gold) => `${lives} lives, ${gold} gold`,
  waveOf: (wave, waves) => `Wave ${wave} of ${waves}`,
  enemies: { walker: 'Soldiers', runner: 'Runners', brute: 'Giants', shell: 'Hard shells' },
  horn: 'Blow the horn',
  start: (wave) => `Blow the horn, start wave ${wave}`,
  waveOn: (wave) => `Wave ${wave} is coming. You can still build.`,
  speed: 'Speed',
  pickCell: 'Tap a grass cell to build a tower.',
  towers: { arrow: 'Bow', cannon: 'Cannon', frost: 'Frost' },
  about: {
    arrow: 'Fast, one at a time.',
    cannon: 'Slow, hits a group, harder in frost.',
    frost: 'Slows a group, but not runners.',
  },
  level: (name, level) => `${name}, level ${level}`,
  upgrade: 'Upgrade',
  highest: 'Highest level',
  sell: 'Sell',
  close: 'Close',
  cleared: (wave) => `Wave ${wave} cleared.`,
  won: 'The keep stands!',
  wonLine: (lives) => `${lives} lives left after ten waves.`,
  lost: 'The keep has fallen.',
  lostLine: (wave) => `Stopped at wave ${wave}.`,
  again: 'New game',
  board: 'The map. Arrow keys choose a cell, W A S D move, plus and minus zoom, 0 shows the whole map, H goes home.',
  look: {
    nearer: 'Nearer',
    farther: 'Farther',
    whole: 'The whole map',
    home: 'To the keep',
    danger: 'Enemies near the keep',
  },
  cell: { grass: 'Grass', road: 'Road', tree: 'Tree', rock: 'Rock', river: 'River' },
  saveFailed: 'This game is not saved yet.',
  dropped: 'The rules have changed, so your last game cannot go on. This is a new one.',
  slowed: 'Enemies slow down while you look',
  more: 'More',
  pause: {
    open: 'Pause',
    title: 'Paused',
    hint: 'Touch beside it to see the map.',
    aside: 'See the map, still paused',
    still: 'Paused: you can look and build',
    on: 'Go on',
    again: 'Restart',
    sure: 'Drop this game?',
    leave: 'Leave',
    loud: 'Sound: on',
    muted: 'Sound: off',
  },
  settings: {
    title: 'Settings',
    scope: 'Holds for',
    scopeLine: 'What you change from here on.',
    all: 'Every map',
    map: 'This map',
    own: 'For this map only.',
    missing: 'The settings did not load. Try again when you are online.',
    back: 'Back as it was',
    reach: 'Every map, phones and computers.',
    do: 'Reset',
    list: {
      palette: {
        name: 'Colours',
        about: 'Of the buttons and plates.',
        options: { milk: 'Milk', night: 'Night glass', candy: 'Candy' },
      },
      size: {
        name: 'Size of buttons',
        about: 'Phones and computers keep their own.',
        options: { small: 'Small', auto: 'Automatic', large: 'Large' },
      },
      reading: {
        name: 'Slower as you read',
        about: 'While a cell is chosen in a wave.',
        options: { slow: 'Yes', same: 'No' },
      },
      picture: {
        name: 'Picture',
        about: 'Simple: no shadows, for weak devices.',
        options: { fine: 'Fine', simple: 'Simple' },
      },
    },
  },
  noGraphics: 'This device cannot draw 3D yet. Try another browser.',
  noHub: 'Open this game from Tò He.',
  timeout: 'Could not connect to Tò He.',
  broken: 'This game is broken and cannot start.',
};

export const copyFor = (locale: Locale): Copy => (locale === 'en' ? en : vi);

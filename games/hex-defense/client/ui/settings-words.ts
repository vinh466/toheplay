// The words of the settings, which come with their screen after the first picture.
import type { Locale } from '@toheplay/game-sdk';
import type { SettingId, ValueOf } from '../settings/list.ts';

/** The words of every setting and of every option it has. */
type SettingWords = {
  readonly [Id in SettingId]: {
    readonly name: string;
    readonly about: string;
    readonly options: Readonly<Record<ValueOf<Id>, string>>;
  };
};

export interface SettingsWords {
  readonly scope: string;
  readonly scopeLine: string;
  readonly all: string;
  readonly map: string;
  readonly own: string;
  readonly language: string;
  readonly languageLine: string;
  readonly languageName: string;
  readonly back: string;
  readonly reach: string;
  readonly do: string;
  readonly pace: (pictures: number) => string;
  readonly list: SettingWords;
}

export const SETTINGS_WORDS: Readonly<Record<Locale, SettingsWords>> = {
  vi: {
    scope: 'Áp dụng cho',
    scopeLine: 'Những gì bạn đổi từ đây.',
    all: 'Mọi map',
    map: 'Map này',
    own: 'Chỉ cho map này.',
    language: 'Ngôn ngữ',
    languageLine: 'Language. Mọi trò chơi.',
    languageName: 'Tiếng Việt',
    back: 'Về như cũ',
    reach: 'Mọi map, cả điện thoại và máy tính.',
    do: 'Đặt lại',
    pace: (pictures) => `Đợt vừa rồi: ${pictures} hình mỗi giây.`,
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
      where: {
        name: 'Nút ở đâu',
        about: 'Khi chọn một ô.',
        options: { updown: 'Trên dưới', below: 'Dưới ô', ring: 'Quanh ô', dock: 'Đáy màn' },
      },
      touches: {
        name: 'Xây và nâng',
        about: 'Bán thì luôn hai chạm.',
        options: { two: 'Hai chạm', one: 'Một chạm' },
      },
      says: {
        name: 'Thẻ tháp',
        about: 'Khi xem một tháp.',
        options: { worth: 'Hạ mấy con', numbers: 'Số liệu', line: 'Một câu' },
      },
      reading: {
        name: 'Đọc thì giặc chậm',
        about: 'Khi đang chọn một ô giữa đợt.',
        options: { slow: 'Có', same: 'Không' },
      },
      music: {
        name: 'Nhạc',
        about: 'Ngày, chạng vạng và đêm mỗi lúc một bài.',
        options: { off: 'Tắt', quiet: 'Nhỏ', medium: 'Vừa', loud: 'Lớn' },
      },
      picture: {
        name: 'Hình',
        about: 'Nhẹ: bỏ bóng đổ, cho máy yếu.',
        options: { fine: 'Đẹp', simple: 'Nhẹ' },
      },
      numbers: {
        name: 'Số sát thương',
        about: 'Hiện trên đầu quái.',
        options: { sum: 'Cộng dồn', each: 'Từng đòn', falls: 'Chỉ khi hạ', off: 'Tắt' },
      },
      meter: {
        name: 'Bảng sức đánh',
        about: 'Tháp nào đánh được bao nhiêu.',
        options: { small: 'Nhỏ', open: 'Mở sẵn', after: 'Sau mỗi đợt', off: 'Tắt' },
      },
    },
  },
  en: {
    scope: 'Holds for',
    scopeLine: 'What you change from here on.',
    all: 'Every map',
    map: 'This map',
    own: 'For this map only.',
    language: 'Language',
    languageLine: 'Ngôn ngữ. Every game.',
    languageName: 'English',
    back: 'Back as it was',
    reach: 'Every map, phones and computers.',
    do: 'Reset',
    pace: (pictures) => `The last wave: ${pictures} pictures a second.`,
    list: {
      palette: {
        name: 'Colours',
        about: 'Of the buttons and plates.',
        options: { milk: 'Milk', night: 'Night glass', candy: 'Candy' },
      },
      size: {
        name: 'Button size',
        about: 'Phones and computers keep their own.',
        options: { small: 'Small', auto: 'Automatic', large: 'Large' },
      },
      where: {
        name: 'Buttons',
        about: 'At a chosen cell.',
        options: { updown: 'Both sides', below: 'Below', ring: 'Around', dock: 'At the edge' },
      },
      touches: {
        name: 'To build',
        about: 'Also to raise. Selling always takes two.',
        options: { two: 'Two taps', one: 'One tap' },
      },
      says: {
        name: 'Tower card',
        about: 'While you look at one.',
        options: { worth: 'How many', numbers: 'Numbers', line: 'A sentence' },
      },
      reading: {
        name: 'Slower as you read',
        about: 'While a cell is chosen in a wave.',
        options: { slow: 'Yes', same: 'No' },
      },
      music: {
        name: 'Music',
        about: 'A piece each for day, dusk and night.',
        options: { off: 'Off', quiet: 'Quiet', medium: 'Medium', loud: 'Loud' },
      },
      picture: {
        name: 'Picture',
        about: 'Simple: no shadows, for weak devices.',
        options: { fine: 'Fine', simple: 'Simple' },
      },
      numbers: {
        name: 'Damage numbers',
        about: 'Over the enemies.',
        options: { sum: 'Added up', each: 'Every hit', falls: 'Only falls', off: 'Off' },
      },
      meter: {
        name: 'Damage meter',
        about: 'What each tower deals.',
        options: { small: 'Small', open: 'Open', after: 'After waves', off: 'Off' },
      },
    },
  },
};

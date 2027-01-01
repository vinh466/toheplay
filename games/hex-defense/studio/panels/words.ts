// The Studio's words, but for those of the faults (draft/faults.ts). One language: those who make levels speak it.
import type { Who } from '../../bots/player.ts';
import type { Hour, Season } from '../../rules/level.ts';
import type { Note } from '../bench/bench.ts';
import { TROUBLES } from '../draft/faults.ts';
import type { Miss } from '../draft/finished.ts';
import type { CoverMark, Tool } from './model.ts';

export const WORDS = {
  open: 'Mở màn khác',
  create: 'Màn mới',
  newId: 'man-moi',
  levels: 'Trong game',
  drafts: 'Bản nháp trên máy này',
  starts: 'Bắt đầu từ đất có sẵn',
  changed: 'đang sửa',
  unwon: 'chưa thắng',
  unwonHint: 'Chưa ai thắng màn này đúng như file trong game bây giờ, theo luật bây giờ.',
  forget: 'Bỏ bản nháp',
  unreadable: 'Bản nháp không đọc được ở đây.',
  exportDraft: 'Lưu ra file',
  id: 'Tên file',
  idHint: 'Đặt tên trước khi cho máy chơi: đổi tên là một bản khác, phải chơi và thắng lại.',
  undo: 'Hoàn tác',
  redo: 'Làm lại',
  openFile: 'Mở file',
  exportFile: 'Xuất file',
  play: 'Chơi thử',
  playWaits: 'Máy đang chơi. Chờ máy xong, hoặc bấm “Dừng”, rồi chơi thử.',
  write: 'Ghi vào game',
  checks: { sound: 'Kiểm tra', played: 'Máy chơi', won: 'Bạn thắng' },
  has: 'đã xong',
  lacks: 'còn thiếu',
  took: (handed: number, full: number) => `Vẽ ${handed} ms, hiện ${full} ms`,
  tookLong: 'Từ lúc sửa đến khi hình được giao cho card, và đến khi card vẽ xong.',

  tools: { hand: 'Xem', land: 'Đất', cover: 'Phủ', ways: 'Đường', rivers: 'Sông' } satisfies Record<Tool, string>,
  hints: {
    hand: 'Kéo để đi, lăn chuột để lại gần. Kéo một điểm để dời nó.',
    land: 'Tô đất ở một độ cao, hoặc tô biển để xoá. Giữ phím cách hoặc nút chuột phải để kéo bản đồ.',
    cover: 'Nói trước ô nào có rừng, đá hay để trống. Ô không nói thì máy tự chọn.',
    ways: 'Bấm lên đất để thêm điểm cho đường đang chọn. Kéo điểm để dời, phím Delete để bỏ.',
    rivers: 'Bấm để thêm điểm cho sông đang chọn. Hai đầu có thể nằm ngoài biển.',
  } satisfies Record<Tool, string>,
  height: 'Độ cao',
  sea: 'Biển',
  size: 'Cỡ cọ',
  cover: { t: 'Rừng', o: 'Đá', '.': 'Để trống', ' ': 'Tuỳ máy' } satisfies Record<CoverMark, string>,
  way: (index: number, gate: number) => `Đường ${index}, cửa ${gate}`,
  river: (index: number) => `Sông ${index}`,
  points: (count: number) => `${count} điểm`,
  newGate: 'Thêm cửa',
  another: 'Thêm đường từ cửa này',
  newRiver: 'Thêm sông',
  setGate: 'Bấm lên đất để đặt cửa.',
  setNext: 'Bấm lên đất để đặt điểm đầu tiên sau cửa.',
  setSpring: 'Bấm hai chỗ: nơi sông bắt đầu, rồi nơi nó chảy tới.',
  removePin: 'Bỏ điểm đang chọn',
  remove: 'Xoá',

  drawing: 'Cách vẽ',
  woods: 'Rừng',
  clear: 'Trống cạnh đường',
  bends: 'Quanh co',
  seed: 'Số gieo',
  roll: 'Gieo số khác',
  bridges: 'Cho cầu qua biển',
  scene: 'Cảnh',
  season: 'Mùa',
  seasons: {
    ...{ green: 'Xanh', 'early-autumn': 'Chớm thu', harvest: 'Lúa chín' },
    ...{ autumn: 'Thu', 'late-autumn': 'Cuối thu', snow: 'Tuyết' },
  } satisfies Record<Season, string>,
  hours: { day: 'Ngày', dusk: 'Chiều', night: 'Đêm' } satisfies Record<Hour, string>,
  fromWave: 'từ đợt',
  addHour: 'Thêm giờ',
  begin: 'Lúc đầu',
  gold: 'Vàng',
  lives: 'Mạng',
  towers: 'Tháp được xây',

  waves: 'Đợt quái',
  wave: (index: number) => `Đợt ${index}`,
  health: 'Máu %',
  reward: 'Thưởng',
  enemy: 'Quái',
  count: 'Số con',
  gap: 'Nhịp ra',
  after: 'Chờ',
  gate: 'Cửa',
  steps: 'Nhịp ra và chờ tính bằng nhịp: 20 nhịp là 1 giây.',
  addGroup: 'Thêm nhóm',
  addWave: 'Thêm đợt',
  copyWave: 'Chép đợt này',
  earlier: 'Đưa lên trước',
  later: 'Đưa ra sau',

  machines: 'Máy chơi',
  wish: 'Mong người thường thắng, trên 100 ván',
  strength: 'Độ khó: máu quái, %',
  search: 'Dò độ khó',
  tryOut: 'Cho máy chơi',
  stop: 'Dừng',
  played: (games: number) => `Đã chơi ${games} ván`,
  searching: 'Đang dò',
  trying: 'Đang chơi',
  who: { weak: 'Người yếu', ordinary: 'Người thường', good: 'Người giỏi' } satisfies Record<Who, string>,
  winsOf: (wins: number, games: number) => `thắng ${wins} / ${games}`,
  fell: 'Thua ở đợt nào',
  fellAt: (games: number, wave: number) => `Đợt ${wave}: thua ${games} ván`,
  neverFell: 'Không thua ván nào.',
  notPlayed: 'Máy chưa chơi bản này. Mỗi loại người chơi sẽ chơi 50 ván.',
  misses: {
    'ordinary-too-rarely': 'Người thường thắng ít hơn mong muốn quá 10 ván trên 100. Dò lại độ khó.',
    'ordinary-too-often': 'Người thường thắng nhiều hơn mong muốn quá 10 ván trên 100. Dò lại độ khó.',
    'good-loses': 'Người giỏi vẫn thua: phải thắng ít nhất 98 ván trên 100.',
    'out-of-order': 'Người chơi kém hơn lại thắng nhiều hơn.',
  } satisfies Record<Miss, string>,
  met: 'Đạt các mốc cân bằng mà 150 ván này đo được.',

  nearer: 'Lại gần',
  farther: 'Ra xa',
  whole: 'Cả khung vẽ',
  faults: (count: number) => (count === 1 ? 'Còn 1 chỗ sai' : `Còn ${count} chỗ sai`),
  lead: 'Tới chỗ sai đầu tiên',
  lastGood: 'Đất bên dưới là bản đúng gần nhất.',

  tryTitle: 'Chơi thử',
  close: 'Đóng',
  wonNow: 'Bạn đã thắng màn này.',
  written: (id: string) =>
    `Đã ghi content/levels/${id}.json. Trước khi commit: chạy “balance --write”, rồi “pnpm verify”.`,
  notSearched: (strength: number) =>
    `Độ khó ${strength} không phải số mà “Dò độ khó” tìm ra cho đúng bản này từ khi mở trang.`,
  exported: 'Đã xuất file.',
  exportedUnfinished: 'Đã xuất bản dở: chỉ mở lại được ở đây, game không nhận.',
  redrawn: 'Công cụ vẽ nay ra đất khác với ô trong file. Ghi lại thì màn sẽ theo đất mới.',
  notKept: 'Trình duyệt không lưu được bản nháp. Hãy xuất file để giữ.',
  noShelf: 'Không gọi được máy chủ của Studio. Nó còn chạy không?',
  noDrawing: 'Phần vẽ bị lỗi. Tải lại trang; bản nháp vẫn còn.',
  noPlaying: 'Máy chơi bị lỗi. Thử lại.',
  noGraphics: 'Trình duyệt này không vẽ được 3D (WebGL).',
  refused: {
    changed: 'File trong game đã bị ai đó đổi từ lúc bạn mở. Xuất bản của bạn ra, rồi mở lại file vừa xuất để ghi đè.',
    'bad-id': 'Tên file không dùng được.',
    'not-sound': 'Máy chủ thấy màn này còn chỗ sai nên không ghi.',
    'other-cells': 'Máy chủ vẽ bản này ra đất khác. Tải lại trang rồi thử lại.',
    'other-hash': 'Tên theo nội dung không khớp. Tải lại trang rồi thử lại.',
    'not-finished': 'Còn thiếu: máy chưa chơi hoặc bạn chưa thắng bản này.',
    taken: 'Trong game đã có màn tên này. Đặt tên khác.',
    'other-draft': 'Trên máy này có bản nháp của một màn khác cũng tên này. Đặt tên khác, hoặc bỏ bản nháp đó.',
    elsewhere: 'Màn tên này đang mở ở trang khác. Đóng nó ở đó trước.',
    broken: 'Máy chủ gặp lỗi và chưa ghi gì. Dòng lỗi nằm ở cửa sổ đang chạy Studio.',
  } as Readonly<Record<string, string>>,
  notWritten: 'Không ghi được.',
  replaces: 'Bạn đang có bản nháp của màn này trên máy. Mở file sẽ thay nó. Mở?',
  forgets: 'Bỏ bản nháp này? Không lấy lại được.',
  leaves: 'Trình duyệt không lưu được bản nháp này: rời đi là mất những gì vừa sửa.\n\nXuất nó ra file rồi rời đi?',
} as const;

const NOTES: Readonly<Record<Exclude<Note['code'], 'bad-choice' | 'bad-file' | 'bad-draft' | 'strangers'>, string>> = {
  elsewhere: 'Màn này đang mở ở trang khác. Đóng nó ở đó, rồi mở lại ở đây.',
  changed: WORDS.refused.changed ?? WORDS.notWritten,
  'not-here': 'Đây là bản nháp của một màn mà game ở nhánh này chưa có. Ghi vào game sẽ thêm nó như một màn mới.',
  gone: 'Bản nháp này không còn nữa.',
  'no-shelf': WORDS.noShelf,
};
/** What is said of an opening, and whether something is wrong. */
export function sayNote(note: Note): { readonly text: string; readonly isTrouble: boolean } {
  switch (note.code) {
    case 'bad-choice':
      return { text: TROUBLES[note.trouble], isTrouble: true };
    case 'bad-file':
      return { text: `File của màn này trong game không mở được. ${TROUBLES[note.trouble]}`, isTrouble: true };
    case 'bad-draft': {
      const why = TROUBLES[note.trouble];
      const text = `Bản nháp “${note.name}” không mở được ở đây và vẫn được giữ nguyên. ${why} Trong “${WORDS.open}” có thể lưu nó ra file, hoặc bỏ nó.`;
      return { text, isTrouble: true };
    }
    case 'strangers': {
      const names = note.names.map((name) => `“${name}”`).join(', ');
      return {
        text: `File có phần Studio chưa biết: ${names}. Nó được giữ nguyên và ghi lại như cũ.`,
        isTrouble: false,
      };
    }
    default:
      return { text: NOTES[note.code], isTrouble: note.code !== 'not-here' };
  }
}

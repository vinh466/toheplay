// What is wrong with a level, said where it is and in words: the only place that has them. A code without words does not
// compile. The words are Vietnamese, as those of the whole Studio.
import { ENEMIES } from '../../content/units.ts';
import { calledBy } from '../../rules/deeds.ts';
import { fromOffset, type Hex } from '../../rules/hex.ts';
import { MAX_CELLS, MIN_FREE } from '../../rules/land.ts';
import { MAX_WAVE } from '../../rules/level.ts';
import type { Place } from '../../sketch/draw.ts';
import { MOST } from '../../sketch/sketch.ts';
import type { AnyFault } from './check.ts';
import { type Document, strangersIn, type Trouble } from './document.ts';
import { formOf, LONGEST_ID, rangeOf } from './limits.ts';

export interface Said {
  readonly code: AnyFault['code'];
  readonly text: string;
  /** Where: on the land, or a value by its path in the file. Neither if it is about the whole level. */
  readonly at?: Hex;
  readonly path?: string;
}

/** With more than so many places a word at each would cover the land. */
const FEW = 2;
/** The places on the land say in words what is wrong there; else they are only marked, and the words are in a list. */
export const areSaidThere = (faults: readonly Said[]): boolean => faults.filter(({ at }) => at).length <= FEW;

type Code = Exclude<AnyFault['code'], 'field' | 'few-free'>;
/** What is wrong, and what to do about it. */
const WORDS: Readonly<Record<Code, string>> = {
  'not-a-level': 'Đây không phải file màn chơi của Hex Defense.',
  'newer-form': 'File này viết theo mẫu mới hơn bản đang mở.',
  'newer-rules': 'Màn này làm cho bản luật mới hơn bản đang mở.',
  'too-large': `Đất rộng quá: tối đa ${MAX_CELLS} ô, kể cả cầu. Xoá bớt đất.`,
  'ways-end-apart': 'Các đường không về cùng một thành.',
  mark: 'Ô này có ký hiệu lạ.',
  'gate-twice': 'Hai cửa nằm cùng một ô.',
  'way-twice': 'Hai đường từ cửa này giống hệt nhau. Kéo một điểm sang chỗ khác, hoặc xoá một đường.',
  'way-off-road': 'Đường đi ra ngoài phần đã lát.',
  'way-crosses-itself': 'Đường đi qua ô này hai lần.',
  'road-unused': 'Khúc đường này không ai đi.',
  height: 'Độ cao ở đây không hợp với đất: nước và cầu phải nằm sát mặt biển.',
  slope: 'Dốc ở đây không nằm dọc theo đường thẳng.',
  'step-in-road': 'Đường bị hụt bậc ở đây.',
  river: 'Sông bị đứt ở ô này.',
  bridge: 'Cầu ở đây không thẳng, hoặc không vuông góc với sông.',
  'point-at-sea': 'Điểm này nằm ngoài biển. Tô thêm đất dưới nó, hoặc kéo nó vào đất.',
  'point-in-river': 'Cửa, thành và chỗ đường gặp nhau không được nằm trong sông. Kéo điểm này ra.',
  'river-blocked': 'Sông không chảy tới được đây. Kéo điểm này, hoặc bỏ rừng và đá đang chắn.',
  'road-blocked': 'Đường không tới được đây. Nối thêm đất, bật cầu qua biển, hoặc bỏ rừng và đá đang chắn.',
  'point-missed': 'Đường đã nhập vào đường khác trước khi tới điểm này. Bỏ điểm này, hoặc kéo chỗ nhập ra sau nó.',
  'road-loops': 'Nhập vào đường kia thì đường này đi qua đây hai lần. Đổi chỗ nhập.',
  'road-too-steep': 'Hai đường gặp nhau ở đây nhưng cao thấp khác nhau. Tô đất quanh đây về cùng độ cao.',
  'roads-touch': 'Hai đường chạy sát nhau ở đây, nhìn không ra lối nào. Kéo chúng ra xa, hoặc cho nhập hẳn.',
};

/** What a value is, by its path without numbers. */
const NAMES: Readonly<Record<string, string>> = {
  'draft.wish': 'Số ván mong người thường thắng',
  'draft.seed': 'Số gieo',
  'draft.woods': 'Rừng',
  'draft.clear': 'Khoảng trống cạnh đường',
  'draft.bends': 'Độ quanh co',
  'play.strength': 'Độ khó',
  'play.gold': 'Vàng ban đầu',
  'play.lives': 'Mạng',
  'play.waves.#.health': 'Máu quái',
  'play.waves.#.reward': 'Thưởng',
  'play.waves.#.groups.#.count': 'Số con',
  'play.waves.#.groups.#.gap': 'Nhịp ra',
  'play.waves.#.groups.#.after': 'Chờ',
};
/** What is wrong with a value that is no number, by its path without numbers. */
const VALUES: Readonly<Record<string, string>> = {
  id: `Tên file chỉ gồm chữ thường không dấu, số và gạch nối, như “ho-giua-lang”, dài nhất ${LONGEST_ID} ký tự.`,
  'draft.keep': 'Thành nằm ngoài khung vẽ.',
  'draft.ways': 'Chưa có đường nào cho giặc đi. Chọn “Đường” rồi bấm lên đất để đặt cửa đầu tiên.',
  'draft.ways.#': `Mỗi cửa tối đa ${MOST.waysOfGate} đường, mỗi đường tối đa ${MOST.points} điểm.`,
  'draft.ways.#.#': 'Đường đi qua điểm này hai lần, hoặc điểm nằm trên thành hay ngoài khung vẽ.',
  'draft.rivers': `Tối đa ${MOST.rivers} sông.`,
  'draft.rivers.#': `Sông cần ít nhất hai điểm, nhiều nhất ${MOST.points}.`,
  'draft.rivers.#.#': 'Sông đi qua điểm này hai lần, hoặc điểm nằm ngoài khung vẽ.',
  'play.waves': 'Màn cần ít nhất một đợt, nhiều nhất 100.',
  'play.waves.#.groups': `Đợt này cần ít nhất một nhóm, và cả đợt không quá ${MAX_WAVE} con.`,
  'play.waves.#.groups.#.enemy': 'Loại quái này game không có.',
  'play.waves.#.groups.#.gate': 'Nhóm này ra từ một cửa không còn nữa. Chọn cửa khác.',
  'play.towers': 'Phải mở ít nhất một loại tháp, mỗi loại một lần.',
  'play.towers.#': 'Loại tháp này game không có.',
  'play.look.season': 'Mùa này game không có.',
  'play.look.hours': 'Cần ít nhất một giờ trong ngày, nhiều nhất 6.',
  'play.look.hours.#.from': 'Giờ sau phải bắt đầu ở đợt muộn hơn giờ trước.',
};

const hexOf = ([column, row]: Place): Hex => fromOffset(column, row);

/** The cell a value of the sketch is about, if it is about one. */
function placeOf({ sketch }: Document, path: string): Hex | undefined {
  if (path === 'draft.keep') return hexOf(sketch.keep);
  const [, kind, line, point] = /^draft\.(ways|rivers)\.(\d+)(?:\.(\d+))?$/.exec(path) ?? [];
  const place = kind && sketch[kind as 'ways' | 'rivers']?.[Number(line)]?.[Number(point ?? 0)];
  return place ? hexOf(place) : undefined;
}

/** Where in the waves a value is: people count from one. */
function wherein(path: string): string {
  const [, wave, group] = /^play\.waves\.(\d+)(?:\.groups\.(\d+))?/.exec(path) ?? [];
  if (wave === undefined) return '';
  return `Đợt ${Number(wave) + 1}${group === undefined ? '' : `, nhóm ${Number(group) + 1}`}: `;
}

/** Those one calls count among the most a wave may have, and nobody sees them in the list. */
function callersIn({ play }: Document, path: string): string {
  const groups = play.waves[Number(path.split('.')[2])]?.groups ?? [];
  return groups
    .map(({ enemy }, i) => {
      const called = Object.hasOwn(ENEMIES, enemy) ? calledBy(enemy)?.count : undefined;
      return called ? ` Nhóm ${i + 1}: mỗi con đẻ thêm ${called} con, nên chiếm ${called + 1} chỗ.` : '';
    })
    .join('');
}

function sayField(document: Document, path: string): string {
  if (path === 'draft.land') {
    const isBare = !document.sketch.land.some((row) => row.trim() !== '');
    return isBare
      ? 'Chưa có đất. Chọn “Đất” rồi tô lên biển.'
      : `Đất tô rộng quá: tối đa ${MOST.land.toLocaleString('vi-VN')} ô.`;
  }
  if (path === 'draft.ways' && document.sketch.ways.length > 0) {
    return `Nhiều đường quá: tối đa ${MOST.ways} đường. Xoá bớt.`;
  }
  if (strangersIn(document).includes(path)) {
    return `File có phần “${path}” mà bản game này không nhận. Studio giữ nguyên nó; ghi vào game thì cần bản mới hơn.`;
  }
  const form = formOf(path);
  const range = rangeOf(path);
  if (range) {
    const [least, most] = [range.least, range.most].map((number) => number.toLocaleString('vi-VN'));
    return `${wherein(path)}${NAMES[form]} phải là số nguyên từ ${least} đến ${most}.`;
  }
  if (form === 'play.waves.#.groups') return wherein(path) + VALUES[form] + callersIn(document, path);
  return wherein(path) + (VALUES[form] ?? `Giá trị ở “${path}” không đúng.`);
}

/** A fault in words, and where it is. */
export function say(document: Document, fault: AnyFault): Said {
  const { code } = fault;
  if (code === 'field') {
    const at = placeOf(document, fault.path);
    return { code, text: sayField(document, fault.path), path: fault.path, ...(at ? { at } : {}) };
  }
  if (code === 'few-free') {
    const text = `Đường này chỉ có ${fault.free} ô trống kề bên để xây tháp, cần ít nhất ${MIN_FREE}. Bớt rừng, hoặc thêm đất.`;
    return { code, text, at: fault.at };
  }
  return { code, text: WORDS[code], ...('at' in fault ? { at: fault.at } : {}) };
}

/** Why a file cannot be opened, in words. */
export const TROUBLES: Readonly<Record<Trouble, string>> = {
  'no-json': 'File này không đọc được: không phải JSON.',
  'not-a-level': WORDS['not-a-level'],
  'newer-form': WORDS['newer-form'],
  'newer-rules': WORDS['newer-rules'],
  'no-sketch': 'File này chỉ có ô, không có bản vẽ, nên không sửa ở đây được.',
  broken: 'File này thiếu hoặc sai cấu trúc, không mở được.',
};

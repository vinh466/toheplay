// The words of the last forms and of whom a tower aims at (hud/choices.ts). Only a land that opens them needs these, so
// they come after the first picture.
import type { Locale } from '@toheplay/game-sdk';
import type { Aim, FormId, LastForm } from '../../content/forms.ts';

type Row = readonly [name: string, value: string];
type Length = (value: number) => string;
/** What a form does, in one sentence. Where a star stands in it, whom the tower aims at: its player may have said. */
const does =
  (about: Readonly<Record<FormId, string>>, whom: Readonly<Record<Aim, string>>) =>
  (form: FormId, aim: Aim): string =>
    about[form].replace('*', whom[aim]);

const vi = {
  names: {
    ...{ rain: 'Mưa Tên', bolt: 'Nỏ Thần', owl: 'Mắt Cú' },
    ...{ oil: 'Dầu Lửa', great: 'Thần Công', cluster: 'Pháo Chùm' },
    ...{ storm: 'Bão Tuyết', freeze: 'Đóng Băng', brittle: 'Băng Giòn' },
  } satisfies Record<FormId, string>,
  does: does(
    {
      rain: 'Bắn ba con một lượt.',
      bolt: 'Một mũi xuyên qua cả hàng.',
      owl: 'Bắn rất xa, xuyên giáp, nhắm con *.',
      oil: 'Để lại lửa trên đường, giáp không đỡ được.',
      great: 'Một phát rất mạnh, nổ rộng, nạp lâu.',
      cluster: 'Nổ làm ba chỗ dọc theo đường.',
      storm: 'Con nào trong tầm cũng đi chậm và bị đau.',
      freeze: 'Làm cả nhóm đứng im một lúc.',
      brittle: 'Con nào dính băng thì tháp nào đánh cũng đau hơn.',
    },
    { keep: 'gần thành nhất', strongest: 'mạnh nhất', tower: 'gần tháp nhất', last: 'đi sau cùng' },
  ),
  form: 'Dạng cuối',
  title: (tower: string) => `Dạng cuối của ${tower}`,
  note: 'Chọn một, giữ đến hết ván.',
  /** `isNext`: it is still to come, or else it runs. */
  worth: (wave: number, isNext: boolean) => `Đủ hạ mấy con đợt ${isNext ? 'sau' : 'này'}, đợt ${wave}:`,
  /** Read aloud. */
  less: (now: string, next: string) => `từ ${now} xuống ${next}`,
  stays: (now: string) => `giữ ${now}`,
  taken: 'Đã có rồi',
  once: 'Mỗi dạng chỉ một tháp',
  take: (name: string) => `Chọn ${name}`,
  picked: 'đang xem',
  ahead: 'Lên nữa thì chọn một dạng cuối:',
  /** What it strikes, where that is not one or a circle. */
  hits: ({ targets, line, parts, isAround }: Partial<LastForm>): string | undefined =>
    line ? 'cả hàng' : targets ? `${targets} con` : parts ? `${parts.count} chỗ` : isAround ? 'cả tầm' : undefined,
  /** What only some of them do. */
  more: ({ line, fire, stops, brittle, pierces }: Partial<LastForm>, seconds: Length, cells: Length): Row[] => [
    ...(line ? [['Tên bay', cells(line)] as const] : []),
    ...(fire ? [['Lửa cháy', seconds(fire.lasts)] as const] : []),
    ...(stops ? [['Đứng im', seconds(stops)] as const] : []),
    ...(brittle ? [['Đau thêm', `+${brittle}%`] as const] : []),
    ...(pierces ? [['Giáp', 'xuyên qua'] as const] : []),
  ],
  aim: {
    name: 'Ngắm',
    title: (name: string) => `${name} này ngắm con nào?`,
    names: {
      ...{ keep: 'Gần thành', strongest: 'Mạnh nhất', tower: 'Gần tháp', last: 'Cuối hàng' },
    } satisfies Record<Aim, string>,
    about: {
      keep: 'Con gần thành nhất trong tầm.',
      strongest: 'Con nhiều máu nhất trong tầm.',
      tower: 'Con gần tháp này nhất.',
      last: 'Con đi sau cùng trong tầm.',
    } satisfies Record<Aim, string>,
    frost: 'Con chưa đi chậm vẫn được chọn trước.',
    poison: 'Con chưa dính độc vẫn được chọn trước.',
    any: 'Đổi lúc nào cũng được.',
    holds: 'đang dùng',
  },
};

export type FormsWords = typeof vi;

const en: FormsWords = {
  names: {
    ...{ rain: 'Arrow Rain', bolt: 'Great Bow', owl: 'Owl Eye' },
    ...{ oil: 'Fire Oil', great: 'Big Gun', cluster: 'Cluster' },
    ...{ storm: 'Blizzard', freeze: 'Deep Ice', brittle: 'Thin Ice' },
  },
  does: does(
    {
      rain: 'Shoots three at once.',
      bolt: 'One bolt through the whole line.',
      owl: 'Shoots very far, through armour, at the *.',
      oil: 'Leaves fire on the road; armour does not help.',
      great: 'One very strong shot, wide, slow to load.',
      cluster: 'Bursts in three places along the road.',
      storm: 'All in reach walk slowly and are hurt.',
      freeze: 'Makes a group stand still for a while.',
      brittle: 'Who wears its ice is hurt more by every tower.',
    },
    { keep: 'one nearest to the keep', strongest: 'strongest', tower: 'nearest', last: 'last' },
  ),
  form: 'Last form',
  title: (tower) => `Last form: ${tower}`,
  note: 'Choose one. It stays to the end.',
  worth: (wave, isNext) => `Can fell of ${isNext ? 'the next' : 'this'} wave, ${wave}:`,
  less: (now, next) => `from ${now} down to ${next}`,
  stays: (now) => `stays ${now}`,
  taken: 'Taken',
  once: 'One of each form',
  take: (name) => `Take ${name}`,
  picked: 'shown now',
  ahead: 'Next it takes one last form:',
  hits: ({ targets, line, parts, isAround }) =>
    line
      ? 'the line'
      : targets
        ? String(targets)
        : parts
          ? `${parts.count} places`
          : isAround
            ? 'all in reach'
            : undefined,
  more: ({ line, fire, stops, brittle, pierces }, seconds, cells) => [
    ...(line ? [['Flies', cells(line)] as const] : []),
    ...(fire ? [['Fire burns', seconds(fire.lasts)] as const] : []),
    ...(stops ? [['Stand still', seconds(stops)] as const] : []),
    ...(brittle ? [['Hurt more', `+${brittle}%`] as const] : []),
    ...(pierces ? [['Armour', 'no help'] as const] : []),
  ],
  aim: {
    name: 'Aim',
    title: (name) => `Whom does this ${name} take?`,
    names: { keep: 'Near keep', strongest: 'Most health', tower: 'Near tower', last: 'Last' },
    about: {
      keep: 'Who is nearest to the keep.',
      strongest: 'Who has the most health.',
      tower: 'Who is nearest to this tower.',
      last: 'Who walks last.',
    },
    frost: 'Who walks at full speed still comes first.',
    poison: 'Who has no poison yet still comes first.',
    any: 'Change it at any time.',
    holds: 'in use',
  },
};

export const FORMS_WORDS: Readonly<Record<Locale, FormsWords>> = { vi, en };

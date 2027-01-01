// The sixteen lands of the trial as levels, with the waves of the first level: they have no waves of their own yet. And
// the road of islands they will be, for all that must be right with one level, with two and with sixteen.

import first from '../content/levels/first.json' with { type: 'json' };
import { FIRST_LEVEL } from '../content/levels.ts';
import type { EnemyKind } from '../content/units.ts';
import { type Level, type LevelText, type Look, readLevel } from '../rules/level.ts';
import type { Cells } from '../sketch/draw.ts';

export function levelOn(map: Cells, look: Look = FIRST_LEVEL.look): Level {
  const { text: _text, ...rest } = first;
  const { level, faults } = readLevel({ ...rest, play: { ...first.play, ...map, look } });
  if (!level) throw new Error(JSON.stringify(faults));
  return level;
}

/** Their names from the game's page, the longest of them too. */
const NAMES: readonly (readonly [land: string, vi: string, en: string, hint: string, hintEn: string])[] = [
  [
    'ho-giua-lang',
    'Hồ giữa làng',
    'Lake in the village',
    'Bờ hồ, hay phía trong khúc quanh?',
    'The shore, or inside the turn?',
  ],
  [
    'nga-ba',
    'Ngã ba đêm',
    'Fork by night',
    'Trước chỗ hai đường nhập một, hay sau?',
    'Before two roads join, or after?',
  ],
  ['mong-ngua', 'Vịnh móng ngựa', 'Horseshoe bay', 'Một con đường quanh cả vịnh.', 'One road around a bay.'],
  [
    'doi-bac-thang',
    'Đồi bậc thang',
    'Terraced hill',
    'Mặt trong, hay mặt ngoài vòng xoáy?',
    'Inside or outside of the spiral?',
  ],
  ['song-cau', 'Sông và ba cầu', 'River, three bridges', 'Giữ cầu nào trước?', 'Which bridge first?'],
  ['duong-tach', 'Đường tách đôi', 'The road that splits', 'Chỗ thắt, hay cả hai nhánh?', 'The neck, or both arms?'],
  ['hem-nui', 'Hẻm núi', 'The gorge', 'Ô nào thấy được ba khúc quanh?', 'Which cell sees three bends?'],
  ['quan-dao', 'Quần đảo', 'The islands', 'Sớm trên nhiều đảo, hay muộn trên một?', 'Early on many, or late on one?'],
  ['bon-cua', 'Bốn cửa', 'Four gates', 'Phía nào để mỏng?', 'Which side do I leave thin?'],
  ['cau-dai', 'Cầu dài', 'The long bridge', 'Một đường dài, rất ít chỗ xây.', 'One long road, hardly any room.'],
  ['hai-cang', 'Hải cảng', 'The harbour', 'Bờ biển, hay trên đồi?', 'The shore, or the hill?'],
  ['rung-ram', 'Rừng rậm', 'Deep wood', 'Năm mươi ba ô trống: ô nào?', 'Fifty-three free cells: which?'],
  ['thung-lung', 'Thung lũng dài', 'The long valley', 'Đứng ở đâu dọc con đường?', 'Where along the road?'],
  ['dong-ho-cat', 'Đồng hồ cát', 'The hourglass', 'Trên chỗ thắt, hay dưới?', 'Above the neck, or below?'],
  ['ngoi-sao', 'Ngôi sao', 'The star', 'Năm cửa, một vòng xoáy quanh thành.', 'Five gates, one swirl.'],
];

/** What a land to come is called on the game's page, and its one question. */
export function textOf(land: string): LevelText | undefined {
  const named = NAMES.find(([id]) => id === land);
  if (!named) return undefined;
  const [, vi, en, hint, hintEn] = named;
  return { name: { vi, en }, hint: { vi: hint, en: hintEn } };
}

type Drawing = { readonly name: string; readonly map: Cells };

/** The same level with somebody at the head of its first wave: for walks that are to meet a boss soon. */
export const ledBy = (level: Level, enemy: EnemyKind): Level => ({
  ...level,
  waves: level.waves.map((wave, i) =>
    i > 0 ? wave : { ...wave, groups: [{ enemy, count: 1, gap: 1, after: 0, gate: 0 }, ...wave.groups] },
  ),
});
/** The one of the lands to come that a boss is met on, as in the game. */
const LED = 'mong-ngua';

/** The season of each chapter to come. */
const CHAPTERS = ['green', 'autumn', 'snow'] as const;

/** The first level of the game, then so many lands more, each with an id, a name and a content of its own. */
export function campaignOf(count: number, drawings: readonly Drawing[]): Level[] {
  const more = NAMES.slice(0, count - 1).map(([land, vi, en, hint, hintEn], i): Level => {
    const map = drawings.find(({ name }) => name.replace('.json', '') === land)?.map;
    if (!map) throw new Error(`no land ${land}`);
    const text: LevelText = { name: { vi, en }, hint: { vi: hint, en: hintEn } };
    const season = CHAPTERS[Math.floor((i + 1) / 4) % CHAPTERS.length] ?? 'green';
    // Another land has another name by content, or a save would take one for the other.
    const hash = (i + 2).toString(16).padStart(64, '0');
    const level = levelOn(map, { ...FIRST_LEVEL.look, season });
    return { ...(land === LED ? ledBy(level, 'mother') : level), id: land, hash, text };
  });
  return [FIRST_LEVEL, ...more].slice(0, count);
}

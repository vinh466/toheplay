// The words of the islands, of the end of a level, of a wave that comes and of the lesson. They come with the file that
// shows them, after the first picture. Short, for they stand on small plates; and without blame: a lost game tells who
// got through and what stops them, never how often one has tried.
import type { Locale } from '@toheplay/game-sdk';
import type { GradeId } from '../../content/grades.ts';
import type { Lamp } from '../../content/lamps.ts';
import { LIGHT } from '../../content/units.ts';

/** Two that do it together come first, and count as one among those of whom any will do. */
const anyOf = (towers: readonly string[], isPair: boolean, and: string, or: string): string => {
  const first = isPair ? 2 : 1;
  return [towers.slice(0, first).join(and), ...towers.slice(first)].join(or);
};

const vi = {
  /** A land without a name: one that is only tried. */
  land: (number: number) => `Đảo ${number}`,
  title: 'Các đảo',
  place: (number: number, all: number) => `Đảo ${number} trên ${all}`,
  opens: (land: string) => `Giữ được ${land} thì mở.`,
  closed: 'Chưa mở',
  enter: 'Vào đảo',
  on: 'Chơi tiếp',
  again: 'Chơi lại',
  /** Where a game is under way, for one at another strength. */
  anew: 'Ván mới',
  wave: (wave: number, waves: number) => `Đợt ${wave}/${waves}`,
  /** Another island has a game under way: it, and its wave, stand under the question. */
  drop: 'Bỏ ván dở?',
  dropped: (land: string, wave: number, waves: number) => `${land} · đợt ${wave}/${waves}`,
  before: 'Đảo trước',
  after: 'Đảo sau',
  soon: 'Sắp có thêm đảo',
  lamps: (lit: number, all: number) => `${lit} trên ${all} đèn`,
  lamp: { held: 'Giữ được thành', whole: 'Không mất mạng nào', hard: 'Giữ ở mức Khó' } satisfies Record<Lamp, string>,
  /** The chosen strength, for who hears the plate. */
  strength: (name: string) => `Mức ${name}`,
  /** What each strength means. `isMore`: a keep held at "Khó" lights a lamp here that does not burn yet. */
  grade: {
    easy: (): string => 'Quái yếu, cứ thong thả mà xây.',
    middle: (): string => 'Quái vừa sức, chọn chỗ mà xây.',
    hard: (isMore: boolean): string => `Quái khoẻ hơn nhiều.${isMore ? ' Giữ được là thêm một đèn.' : ''}`,
  } satisfies Record<GradeId, (isMore: boolean) => string>,
  lit: 'đèn sáng',
  unlit: 'đèn chưa sáng',
  next: 'Đảo tiếp theo',
  through: 'Lọt vào thành nhiều nhất:',
  /** What an enemy is good at (client/hud/foes.ts). */
  good: {
    large: (harm: number) => `Rất trâu, lọt là mất ${harm} mạng`,
    armoured: () => 'Giáp dày, đỡ bớt đòn',
    fastAndFree: (_harm: number, orPoison = false) => `Nhanh, không sợ băng${orPoison ? ' và độc' : ''}`,
    fast: () => 'Chạy nhanh',
    free: (_harm: number, orPoison = false) => `Không sợ băng${orPoison ? ' và độc' : ''}`,
    plain: () => 'Không có gì đặc biệt',
    calls: (harm: number, areArmoured = false) =>
      `Mất máu là đẻ con${areArmoured ? ' có giáp' : ''}. Lọt là mất ${harm} mạng`,
    runs: (harm: number) => `Giáp dày, mất nửa máu là chạy. Lọt là mất ${harm} mạng`,
  },
  stops: (towers: readonly string[], isPair: boolean) =>
    towers.length === 0 ? 'Tháp nào cũng chặn được' : `Sợ ${anyOf(towers, isPair, ' đi với ', ' hoặc ')}`,
  close: 'Đóng',
  lesson: {
    grass: 'Chạm một ô cỏ để xây tháp.',
    tower: 'Chọn một tháp. Chạm lần đầu để xem, lần nữa để xây.',
    towerAtOnce: 'Chọn một tháp để xây.',
    horn: 'Xây thêm, hoặc thổi tù và gọi đợt đầu.',
    raise: 'Đủ vàng rồi: chạm vào tháp để nâng.',
    dark: `Đêm xuống. Trong tối quái chỉ mất ${LIGHT.dark / 10} phần 10 mỗi đòn: xây Đèn cạnh đường.`,
    gates: 'Mũi tên chỉ cổng mà đợt tới sẽ vào.',
    large: 'Đảo này rộng hơn màn hình: kéo để đi quanh, thu nhỏ để thấy cả đảo.',
    poison: 'Mai cứng có giáp, đỡ bớt đòn. Độc ngấm qua giáp: xây một tháp Độc.',
    runs: 'Đá Tảng mất nửa máu là chạy: giữ cả khúc đường cuối.',
  },
};
export type JourneyWords = typeof vi;

const en: JourneyWords = {
  land: (number) => `Island ${number}`,
  title: 'The islands',
  place: (number, all) => `Island ${number} of ${all}`,
  opens: (land) => `Hold ${land} to open it.`,
  closed: 'Not open yet',
  enter: 'Go ashore',
  on: 'Go on',
  again: 'Play again',
  anew: 'New game',
  wave: (wave, waves) => `Wave ${wave}/${waves}`,
  drop: 'Drop it?',
  dropped: (land, wave, waves) => `${land} · wave ${wave}/${waves}`,
  before: 'The island before',
  after: 'The island after',
  soon: 'More islands to come',
  lamps: (lit, all) => `${lit} of ${all} lamps`,
  lamp: { held: 'The keep held', whole: 'No life lost', hard: 'Held at Hard' },
  strength: (name) => `Strength: ${name}`,
  grade: {
    easy: () => 'Gentle foes, so take your time.',
    middle: () => 'A fair match, so choose your spots.',
    hard: (isMore) => `Much stronger foes.${isMore ? ' Hold them for one more lamp.' : ''}`,
  },
  lit: 'lamp lit',
  unlit: 'lamp not lit',
  next: 'Next island',
  through: 'Most got through:',
  good: {
    large: (harm) => `Tough, costs ${harm} lives`,
    armoured: () => 'Thick armour',
    fastAndFree: (_harm, orPoison) => (orPoison ? 'Fast, frost and poison miss them' : 'Fast, frost cannot hold them'),
    fast: () => 'Fast',
    free: (_harm, orPoison) => (orPoison ? 'Frost and poison miss them' : 'Frost cannot hold them'),
    plain: () => 'Nothing special',
    calls: (harm, areArmoured) => `Calls its ${areArmoured ? 'armoured ' : ''}young as it is hurt. Costs ${harm} lives`,
    runs: (harm) => `Thick armour, runs once half hurt. Costs ${harm} lives`,
  },
  stops: (towers, isPair) =>
    towers.length === 0 ? 'Any tower stops them' : `Stopped by ${anyOf(towers, isPair, ' with ', ' or ')}`,
  close: 'Close',
  lesson: {
    grass: 'Tap a grass cell to build a tower.',
    tower: 'Choose a tower. Tap once to look, once more to build.',
    towerAtOnce: 'Choose a tower to build.',
    horn: 'Build more, or blow the horn for the first wave.',
    raise: 'Gold enough: tap a tower to raise it.',
    dark: `Night falls. In the dark a hit takes only ${LIGHT.dark / 10} parts of 10: build a Lamp by the road.`,
    gates: 'The arrows show by which gate the next wave comes.',
    large: 'This land is larger than the screen: drag to look around, zoom out to see it all.',
    poison: 'Hard shells wear armour. Poison works through it: build a Poison tower.',
    runs: 'Boulder runs once half hurt: guard the last of the road too.',
  },
};

export const JOURNEY_WORDS: Readonly<Record<Locale, JourneyWords>> = { vi, en };

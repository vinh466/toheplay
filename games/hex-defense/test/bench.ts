// The bench of the balance: the campaign as the game's page draws it, on the sixteen lands of the trial. Most of them
// are no levels of the game yet (td-content), but numbers that hold on one small island only are worth little. One that
// has become a level is played as that, and no more here. All of the bench is by day: a night is made for its level.
// No land opens last forms (tools/forms.ts asks what those are worth); bosses where the table names one, the others with the packets that bring them.
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { CHOOSES } from '../bots/forms.ts';
import { SKILLS } from '../bots/player.ts';
import { FORMS } from '../content/forms.ts';
import { FIRST_LEVEL, LEVELS } from '../content/levels.ts';
import { ENEMIES, type EnemyKind, LIGHT, TOWERS, type TowerKind } from '../content/units.ts';
import type { Group, Level, Wave } from '../rules/level.ts';
import { levelOn } from './lands.ts';
import { sketches } from './sketches.ts';

export interface Try {
  readonly id: string;
  /** Its place in the campaign: chapter and level. */
  readonly place: string;
  /** Of 100 games, how many the ordinary player should win at "Vừa". */
  readonly wish: number;
  readonly level: Level;
  /** Its strength was set by hand: the lab measures it as it is. */
  readonly isByHand?: boolean;
}

/** Why each of them is: docs/product/games/hex-defense.md, Balance. */
const BY_HAND: readonly string[] = ['duong-tach'];

/** Land, waves, wish, and who closes it. Each chapter begins easier than the last one ended. */
const CAMPAIGN: readonly (readonly [place: string, land: string, waves: number, wish: number, boss?: EnemyKind])[] = [
  ['1.1', 'dao-nho', 8, 95],
  ['1.2', 'ho-giua-lang', 8, 90],
  ['1.3', 'nga-ba', 8, 85],
  ['1.4', 'mong-ngua', 10, 75],
  ['2.1', 'doi-bac-thang', 10, 85],
  ['2.2', 'song-cau', 10, 78],
  ['2.3', 'duong-tach', 10, 70],
  ['2.4', 'hem-nui', 10, 60, 'boulder'],
  ['3.1', 'quan-dao', 10, 76],
  ['3.2', 'bon-cua', 10, 68],
  ['3.3', 'cau-dai', 10, 60],
  ['3.4', 'hai-cang', 10, 50],
  ['4.1', 'rung-ram', 12, 65],
  ['4.2', 'thung-lung', 12, 56],
  ['4.3', 'dong-ho-cat', 12, 48],
  ['4.4', 'ngoi-sao', 12, 40],
];

const g = (enemy: EnemyKind, count: number, gap: number, after = 0): Group => ({ enemy, count, gap, after, gate: 0 });
/** The waves of the trial after the first level's ten. */
const LATER: readonly (readonly Group[])[] = [
  [g('walker', 34, 10), g('shell', 14, 22, 120)],
  [g('runner', 42, 7), g('brute', 8, 54, 60)],
];

/** From the second chapter on every other walker is a shell, half as many: bows alone must not carry a campaign. */
const armoured = (group: Group): Group[] =>
  group.enemy === 'walker' && group.count >= 8
    ? [
        { ...group, count: Math.ceil(group.count / 2), gap: group.gap * 2 },
        {
          ...group,
          enemy: 'shell',
          count: Math.floor(group.count / 4),
          gap: group.gap * 4,
          after: group.after + group.gap,
        },
      ]
    : [group];

/**
 * The first `count` waves, each group through a gate of its own, in turn: shared out among all gates a crowd is none,
 * and cannons have nothing to do. They grow a little faster than the first level's.
 */
function waves(count: number, gates: number, chapter: number): Wave[] {
  return Array.from({ length: count }, (_, i): Wave => {
    const first = FIRST_LEVEL.waves[i];
    const drawn = first?.groups ?? (LATER[(i - 10) % LATER.length] as readonly Group[]);
    const groups = chapter > 1 && i > 2 ? drawn.flatMap(armoured) : drawn;
    const health = first ? first.health * (1 + i * 0.035) : 590 * 1.315 * 1.17 ** (i - 9);
    return {
      groups: groups.map((group, k) => ({ ...group, gate: (i + k) % gates })),
      health: Math.round(health),
      reward: first?.reward || 65,
    };
  });
}

/** Every level the lab plays: the game's own, each with what its maker wishes, and then the bench. */
export function tries(): Try[] {
  const own = LEVELS.map((level): Try => {
    const file = JSON.parse(readFileSync(new URL(`../content/levels/${level.id}.json`, import.meta.url), 'utf8'));
    const wish = file.draft?.wish;
    if (!Number.isInteger(wish)) throw new Error(`${level.id}: how often should an ordinary player win (draft.wish)?`);
    const place = level.id === FIRST_LEVEL.id ? '1.1' : CAMPAIGN.find(([, land]) => land === level.id)?.[0];
    if (!place) throw new Error(`${level.id} has no place in the campaign`);
    return { id: level.id, place, wish, level, ...(BY_HAND.includes(level.id) && { isByHand: true }) };
  });
  return [...own, ...bench().filter(({ id }) => !own.some((one) => one.id === id))];
}

/** The same level where these towers may be built too. */
export const withTowers = (level: Level, more: readonly TowerKind[]): Level => ({
  ...level,
  towers: [...level.towers, ...more.filter((kind) => !level.towers.includes(kind))],
});

/** The large ones of the last wave give way to one who is larger. */
const closedBy = (all: readonly Wave[], boss: EnemyKind): Wave[] =>
  all.map((wave, i) => {
    if (i < all.length - 1) return wave;
    const others = wave.groups.filter(({ enemy }) => enemy !== 'brute');
    return { ...wave, groups: [...others, g(boss, 1, 1, 200)] };
  });

/** Who comes in a level's waves, and who those call. */
function comers({ waves }: Level): EnemyKind[] {
  const all = new Set(waves.flatMap(({ groups }) => groups.map(({ enemy }) => enemy)));
  for (const kind of all) {
    const deed = ENEMIES[kind].deed;
    if (deed?.does === 'calls') all.add(deed.kind);
  }
  return [...all].sort();
}

/**
 * A name for all that a result of the lab on one level depends on, but for the code itself: its land, waves and wish, the
 * players, and the numbers of those towers and enemies it has. So a new level, tower or enemy leaves the results of the
 * others as they are. What a level is called, and how it is dressed, changes nothing in it.
 */
export function playedWith({ level: whole, isByHand, place, wish }: Try): string {
  // Nor does what the lab found itself.
  const { hash: _hash, strength, grades: _grades, text: _text, look, ...level } = whole;
  const only = <Kind extends string, What>(all: Readonly<Record<Kind, What>>, kinds: readonly Kind[]) =>
    kinds.map((kind) => [kind, all[kind]]);
  return createHash('sha256')
    .update(
      JSON.stringify({
        ...{ place, wish, level, SKILLS },
        towers: only(TOWERS, [...level.towers].sort()),
        enemies: only(ENEMIES, comers(whole)),
        ...(isByHand && { strength }),
        ...(look.hours.some(({ hour }) => hour === 'night') && { hours: look.hours, LIGHT }),
        // The last forms, and how each player chooses one, only count where a level allows any.
        ...(level.options && { FORMS, CHOOSES }),
      }),
    )
    .digest('hex');
}

function bench(): Try[] {
  const lands = new Map(sketches().map(({ name, map }) => [name.replace('.json', ''), map]));
  return CAMPAIGN.map(([place, id, count, wish, boss]) => {
    const map = lands.get(id);
    if (!map) throw new Error(`no land ${id}`);
    const level = levelOn(map);
    const drawn = waves(count, level.map.gates.length, Number(place[0]));
    return {
      id,
      place,
      wish,
      level: { ...level, id, gold: 220, waves: boss ? closedBy(drawn, boss) : drawn },
    };
  });
}

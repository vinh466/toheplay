// The strength a game is played at (content/grades.ts). It is put into the state once, when a game starts, with its
// number: so a game, its save and its replay agree, and a level that the lab gives another number later changes no game
// under way. That is why the numbers are no part of a level's name by content (level.ts, `canonical`). "Vừa" is what a
// level is without any of this, and leaves nothing in the state.
import { type GradeId, HEALTH } from '../content/grades.ts';
import { isRecord, type Reader } from './read.ts';

export interface Grade {
  readonly id: keyof typeof HEALTH;
  /** Every enemy's health against the level's own, in percent. */
  readonly percent: number;
}
/** What a level says of it, where the numbers for all levels miss on its land. */
export type Grades = Readonly<Partial<Record<Grade['id'], number>>>;

/** Nothing easier than "Vừa" makes them stronger, and the other way round. */
const RANGE: Readonly<Record<Grade['id'], readonly [least: number, most: number]>> = {
  easy: [1, 100],
  hard: [100, 500],
};
const isId = (id: unknown): id is Grade['id'] => typeof id === 'string' && Object.hasOwn(RANGE, id);

export function readGrades(read: Reader, value: unknown): Grades {
  const given = Object.entries(read.record(value, 'grades', [], Object.keys(RANGE)));
  return Object.fromEntries(
    given.flatMap(([id, percent]) => (isId(id) ? [[id, read.whole(percent, `grades.${id}`, ...RANGE[id])]] : [])),
  );
}

/** What a game of this level gets when it is started so; nothing for "Vừa", and for what nobody knows. */
export const gradeFor = (level: { readonly grades?: Grades }, id: unknown): Grade | undefined =>
  isId(id) ? { id, percent: level.grades?.[id] ?? HEALTH[id] } : undefined;

/** How strong a game, or what a save says is one, is played. */
export const gradeIn = (state: unknown): GradeId =>
  isRecord(state) && isGrade(state.grade) ? state.grade.id : 'middle';

/** Whether a game can have begun with this, by whatever number its level had then. */
export function isGrade(value: unknown): value is Grade {
  if (!isRecord(value) || Object.keys(value).length !== 2 || !isId(value.id)) return false;
  const [least, most] = RANGE[value.id];
  const { percent } = value;
  return Number.isSafeInteger(percent) && (percent as number) >= least && (percent as number) <= most;
}

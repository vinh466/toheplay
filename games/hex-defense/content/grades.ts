// How strong a player wants the enemies, chosen on the plate of an island before a game starts: "Dễ", "Vừa", "Khó". Any
// of them opens the next island. "Vừa" is the level's own strength; the other two are so many percent of it.

/** In the order in which they stand. */
export const GRADES = ['easy', 'middle', 'hard'] as const;
export type GradeId = (typeof GRADES)[number];
/** What a word in a save stands for: "Vừa", where none was chosen yet or only a newer game knows it. */
export const gradeCalled = (word: string | undefined): GradeId => GRADES.find((id) => id === word) ?? 'middle';

/** Every enemy's health against that of the level, in percent, for a level that names none of its own (rules/grade.ts). */
export const HEALTH = { easy: 50, hard: 150 } as const;

// Which look a tower has: that of its last form, or that of its level. The looks that only some lands need come in a file of
// their own, asked for when such a land is opened: those of the last forms, and those of the tower that poisons. Until it
// is there, or if it does not come, a form looks like the highest level, and that tower like its outline.
import type { FormId } from '../../content/forms.ts';
import type { ShooterKind, TowerKind } from '../../content/units.ts';
import type { Level } from '../../rules/level.ts';
import type { ShotLook, TowerForm } from './look.ts';
import { TOWER_LOOKS } from './looks.ts';

/** No tower is higher, at any level or with any form. */
export const HIGHEST = 3;

export type FormsFile = typeof import('./forms.ts');
let file: FormsFile | undefined;

/** Whether something of it can stand on this land. */
export const needsForms = ({ options, towers }: Level): boolean => options !== undefined || towers.includes('poison');

/** Asks for the looks, unless they are here. Whether they are here then; it never fails. */
export async function seekForms(): Promise<FormsFile | undefined> {
  try {
    file ??= await import('./forms.ts');
  } catch (error) {
    console.warn('Hex Defense shows plain towers:', error);
  }
  return file;
}

/** A tower as it is drawn. */
export interface Drawn {
  readonly kind: TowerKind;
  readonly level: number;
  readonly form?: FormId | undefined;
}
/** Under which name that file has it, if it has. */
const lateName = ({ kind, level, form }: Drawn): string => form ?? `${kind}-${level}`;
export const lookOf = (tower: Drawn): TowerForm | undefined =>
  file?.LATE[lateName(tower)] ?? TOWER_LOOKS[tower.kind].forms[tower.level];
/** The name of its picture (client/hud/portraits.ts): another one once its own look is here. */
export const nameOf = (tower: Drawn): string =>
  file?.LATE[lateName(tower)] ? lateName(tower) : `${tower.kind}${tower.level}`;
/** The look by that name. */
export const lookNamed = (name: string): TowerForm | undefined =>
  file?.LATE[name] ?? TOWER_LOOKS[name.slice(0, -1) as TowerKind]?.forms[Number(name.slice(-1))];
export const shotOf = (kind: ShooterKind, form?: FormId): ShotLook =>
  (form && file?.FORM_LOOKS[form].shot) || TOWER_LOOKS[kind].shot;

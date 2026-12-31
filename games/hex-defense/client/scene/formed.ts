// Which look a tower has: that of its last form, or that of its level. The looks of the forms come in a file of their own,
// asked for when a land is opened that has any; until it is there, or if it does not come, a form looks like the highest
// level.
import type { FormId } from '../../content/forms.ts';
import type { ShooterKind, TowerKind } from '../../content/units.ts';
import type { ShotLook, TowerForm } from './look.ts';
import { TOWER_LOOKS } from './looks.ts';

/** No tower is higher, at any level or with any form. */
export const HIGHEST = 3;

export type FormsFile = typeof import('./forms.ts');
let file: FormsFile | undefined;

/** Asks for the looks, unless they are here. Whether they are here then; it never fails. */
export async function seekForms(): Promise<FormsFile | undefined> {
  try {
    file ??= await import('./forms.ts');
  } catch (error) {
    console.warn('Hex Defense shows no last forms:', error);
  }
  return file;
}

/** They are here. */
export const hasForms = (): boolean => file !== undefined;
/** The look of a last form by its name, once it is here. */
export const formLook = (name: string): TowerForm | undefined => file?.FORM_LOOKS[name as FormId];

/** A tower as it is drawn. */
export interface Drawn {
  readonly kind: TowerKind;
  readonly level: number;
  readonly form?: FormId | undefined;
}
export const lookOf = ({ kind, level, form }: Drawn): TowerForm | undefined =>
  (form && file?.FORM_LOOKS[form]) || TOWER_LOOKS[kind].forms[level];
export const shotOf = (kind: ShooterKind, form?: FormId): ShotLook =>
  (form && file?.FORM_LOOKS[form].shot) || TOWER_LOOKS[kind].shot;

// Allowed: a module imports platform/ and its own files.
import { where } from '../../platform/db.ts';

export { secret as alphaValue } from './internal.ts';
export const alphaWhere = where;

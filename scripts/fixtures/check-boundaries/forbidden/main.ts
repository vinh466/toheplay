// Forbidden: the rest of src/ reaches into a module past its index.ts.
import { secret } from './modules/alpha/internal.ts';

export const value = secret;

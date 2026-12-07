// Forbidden: module beta reaches into module alpha past its index.ts.
export { secret } from '../alpha/internal.ts';

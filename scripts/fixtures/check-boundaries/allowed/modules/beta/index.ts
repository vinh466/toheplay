// Allowed: a module imports another module through its index.ts, statically or lazily.
export { alphaValue } from '../alpha/index.ts';
export const loadAlpha = () => import('../alpha/index.ts');

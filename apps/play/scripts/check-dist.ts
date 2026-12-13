// Fails the build when the test hook of the E2E build (`window.__toheTest`, packet K5a, H16) reached a normal build.
// Usage: node scripts/check-dist.ts <dist dir>.
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';

const dist = resolve(process.argv[2] ?? 'dist');
const offenders = readdirSync(dist, { recursive: true, withFileTypes: true })
  .filter((entry) => entry.isFile() && /\.(m?js|html)$/.test(entry.name))
  .map((entry) => join(entry.parentPath, entry.name))
  .filter((file) => readFileSync(file, 'utf8').includes('__toheTest'));
if (offenders.length > 0) {
  console.error(`check-dist: the E2E test hook is in the build: ${offenders.map((f) => relative(dist, f)).join(', ')}`);
  process.exit(1);
}
console.log('check-dist: no test hook in the build');

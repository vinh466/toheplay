// Writes the list of the levels that are built into the game: node tools/list.ts. Which they are and in which order is
// content/order.json, a list of ids; content/files.ts loads their files, for a build takes only what a file names.
// `pnpm --filter @toheplay/game-hex-defense run list` runs this after someone changed the order (without `run`, pnpm
// lists its packages). The Studio does it when it puts a new level at the end (shelf.ts).
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { tidy } from './tidy.ts';

/** The ids in an order.json. It is written by hand too, so it is read with care. */
export function readOrder(text: string): string[] {
  const order: unknown = JSON.parse(text);
  const isId = (id: unknown): id is string => typeof id === 'string' && /^[a-z0-9]+(-[a-z0-9]+)*$/.test(id);
  if (!Array.isArray(order) || order.length === 0 || !order.every(isId)) throw new Error('order.json is a list of ids');
  if (new Set(order).size < order.length) throw new Error('order.json names a level twice');
  return order;
}

/** The list for an order, as the formatter would have it. */
export function listOf(order: readonly string[]): string {
  const nameOf = (id: string) => `level_${id.replaceAll('-', '_')}`;
  const imports = order.map((id) => `import ${nameOf(id)} from './levels/${id}.json' with { type: 'json' };`);
  return tidy(
    'content/files.ts',
    `// Generated from order.json by \`pnpm --filter @toheplay/game-hex-defense run list\`. Do not edit it.
${imports.join('\n')}

/** The files of the levels built into the game, in the order they are played. */
export const FILES = [${order.map(nameOf).join(', ')}];
`,
  );
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const pathOf = (name: string) => fileURLToPath(new URL(`../content/${name}`, import.meta.url));
  const order = readOrder(readFileSync(pathOf('order.json'), 'utf8'));
  writeFileSync(pathOf('files.ts'), listOf(order));
  console.log(`content/files.ts: ${order.join(', ')}`);
}

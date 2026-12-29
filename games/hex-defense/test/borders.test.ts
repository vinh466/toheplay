// The borders between the parts of the game (docs/architecture/hex-defense.md §1): who may import whom, and what the
// parts that must come out the same on every machine may use. A new folder needs a line here.
import { readdirSync, readFileSync } from 'node:fs';
import { posix } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

/** For each part, the parts and packages its files may import; its own files always. The longest name counts. */
const MAY_IMPORT: Readonly<Record<string, readonly string[]>> = {
  rules: ['content'],
  content: ['rules'],
  sketch: ['rules'],
  'client/scene': ['rules', 'content', 'three'],
  'client/ui': ['rules', 'content', '@toheplay/game-sdk'],
  client: ['rules', 'content', 'client/scene', 'client/ui', 'three', '@toheplay', 'game.json'],
};
/** What every engine computes alike. A sine or a root may differ in its last digit, and then two phones part. */
const EXACT = ['abs', 'ceil', 'floor', 'imul', 'max', 'min', 'round', 'sign', 'trunc'];
const SAME_EVERYWHERE = ['rules', 'content', 'sketch'];

const root = fileURLToPath(new URL('../', import.meta.url));
const parts = Object.keys(MAY_IMPORT).sort((a, b) => b.length - a.length);
const within = (path: string, folder: string) => path === folder || path.startsWith(`${folder}/`);
const partOf = (path: string) => parts.find((part) => within(path, part));

interface Source {
  readonly path: string;
  readonly text: string;
}
const sources: Source[] = ['rules', 'content', 'sketch', 'client'].flatMap((folder) =>
  readdirSync(root + folder, { recursive: true, encoding: 'utf8' })
    .filter((name) => name.endsWith('.ts'))
    .map((name) => `${folder}/${name.replaceAll('\\', '/')}`)
    .map((path) => ({ path, text: readFileSync(root + path, 'utf8') })),
);

/** Every import that its part may not make. */
function crossings({ path, text }: Source): string[] {
  const part = partOf(path) as string;
  // As the formatter writes them; one whose name is not in the text cannot be checked, so it is none that is allowed.
  const names = [
    ...text.matchAll(/(?<!['"])\bfrom\s+'([^']+)'(?=;| with )/g),
    ...text.matchAll(/^import '([^']+)'/gm),
    ...text.matchAll(/\bimport\(\s*([^)]*)/g),
  ].map((match) => (match[1] as string).replace(/^'(.*)'$/, '$1'));
  return names.flatMap((name) => {
    const target = name.startsWith('.') ? posix.join(posix.dirname(path), name) : name;
    const other = name.startsWith('.') ? (partOf(target) ?? target) : target;
    const allowed = other === part || (MAY_IMPORT[part] as readonly string[]).some((one) => within(other, one));
    return allowed ? [] : [`${path} imports ${name}`];
  });
}

/** Every use of what may differ between two machines or two moments. */
function differences({ path, text }: Source): string[] {
  const code = text.replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '');
  const used = [...code.matchAll(/\bMath\b(?:\.(\w+))?/g)].filter((match) => !EXACT.includes(match[1] ?? ''));
  const others = [...code.matchAll(/\b(?:Date|Intl|performance|crypto|localeCompare|toLocale\w*)\b|\*\*/g)];
  return [...used, ...others].map((match) => `${path} uses ${match[0]}`);
}

describe('the borders', () => {
  it('are kept by every import', () => {
    expect(sources.length).toBeGreaterThan(20);
    expect(new Set(sources.map(({ path }) => partOf(path)))).toEqual(new Set(parts));
    expect(sources.flatMap(crossings)).toEqual([]);
  });

  it('are seen when they are crossed', () => {
    const cross = (path: string, text: string) => crossings({ path, text }).length;
    expect(cross('rules/game.ts', "import { Color } from 'three';")).toBe(1);
    expect(cross('rules/game.ts', "import '../client/clock.ts';")).toBe(1);
    expect(cross('content/levels.ts', "const x = await import('../sketch/draw.ts');")).toBe(1);
    expect(cross('content/levels.ts', 'const x = await import(name);')).toBe(1);
    expect(cross('sketch/draw.ts', "import type { Light } from '../client/scene/hours.ts';")).toBe(1);
    expect(cross('client/scene/towers/arrow.ts', "import { el } from '../../ui/dom.ts';")).toBe(1);
    expect(cross('client/scene/scene.ts', "import { readSave } from '../save.ts';")).toBe(1);
    expect(cross('client/ui/panel.ts', "export { hourOf } from '../scene/hours.ts';")).toBe(1);
    expect(cross('client/ui/panel.ts', "import { Color } from 'three';")).toBe(1);
    expect(cross('client/game.ts', "import { drawSketch } from '../sketch/draw.ts';")).toBe(1);
    expect(cross('client/scene/towers/arrow.ts', "import { UNIT } from '../../../rules/hex.ts';")).toBe(0);
  });

  it('leave nothing in the rules, the content and the sketches that two machines may count apart', () => {
    const same = sources.filter(({ path }) => SAME_EVERYWHERE.includes(partOf(path) as string));
    expect(same.length).toBeGreaterThan(8);
    expect(same.flatMap(differences)).toEqual([]);
    for (const text of ['Math.sin(1)', 'const { sqrt } = Math;', 'Date.now()', 'x ** 0.5', 'a.localeCompare(b)']) {
      expect(differences({ path: 'rules/game.ts', text }), text).toHaveLength(1);
    }
    expect(differences({ path: 'rules/game.ts', text: '// no Math.sin here\nMath.max(1, 2)' })).toEqual([]);
  });
});

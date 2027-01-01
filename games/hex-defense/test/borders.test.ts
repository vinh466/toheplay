// The borders between the parts of the game (docs/architecture/hex-defense.md §1): who may import whom, and what the
// parts that must come out the same on every machine may use. A new folder needs a line here.
import { readdirSync, readFileSync } from 'node:fs';
import { posix } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

/** For each part, the parts, packages and single files that its files may import; its own files always. `type`: only for
 * its types. */
const MAY_IMPORT: Readonly<Record<string, readonly string[]>> = {
  rules: ['content'],
  content: ['rules'],
  sketch: ['rules'],
  bots: ['rules', 'content'],
  'client/scene': ['rules', 'content', 'three'],
  'client/settings': [],
  'client/sound': ['rules', 'content', 'client/settings', '@toheplay'],
  'client/hud': ['rules', 'content', 'client/scene', 'client/settings', 'client/ui', 'three'],
  'client/ui': ['rules', 'content', 'client/settings', 'type @toheplay/game-sdk'],
  client: [
    'rules',
    'content',
    'client/scene',
    'client/settings',
    'client/ui',
    'client/hud',
    'client/sound',
    'three',
    '@toheplay',
    'game.json',
  ],
  // The page on the developer's machine. What a level is and how it changes knows no page; the game knows none of it.
  'studio/draft': ['rules', 'content', 'sketch', 'bots'],
  'studio/bench': ['rules', 'sketch', 'studio/draft'],
  'studio/work': ['rules', 'content', 'sketch', 'bots', 'studio/draft'],
  'studio/view': ['rules', 'content', 'sketch', 'studio/draft', 'client/scene', 'client/ui', 'three'],
  'studio/panels': [
    'rules',
    'content',
    'sketch',
    'type bots',
    'type studio/bench',
    'studio/draft',
    'studio/work',
    'client/ui',
    'client/hud/skins.ts',
  ],
  studio: [
    'rules',
    'content',
    'sketch',
    'studio/bench',
    'studio/draft',
    'studio/work',
    'studio/view',
    'studio/panels',
    'client',
    '@toheplay/game-sdk',
  ],
};
/** What every engine computes alike. A sine or a root may differ in its last digit, and then two phones part. */
const EXACT = ['abs', 'ceil', 'floor', 'imul', 'max', 'min', 'round', 'sign', 'trunc'];
const SAME_EVERYWHERE = ['rules', 'content', 'sketch', 'bots'];

/** Folders that are not the game: they may use all of it, and nothing of it may use them. */
const AROUND = ['assets', 'scenes', 'test', 'tools', 'dist', 'node_modules'];

const root = fileURLToPath(new URL('../', import.meta.url));
const parts = Object.keys(MAY_IMPORT).sort((a, b) => b.length - a.length);
const within = (path: string, folder: string) => path === folder || path.startsWith(`${folder}/`);
const partOf = (path: string) => parts.find((part) => within(path, part));

interface Source {
  readonly path: string;
  readonly text: string;
}
const foldersIn = (path: string): string[] =>
  readdirSync(root + path, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && !entry.name.startsWith('.'))
    .map((entry) => path + entry.name);
const folders = foldersIn('').filter((name) => !AROUND.includes(name));
const sources: Source[] = folders.flatMap((folder) =>
  readdirSync(root + folder, { recursive: true, encoding: 'utf8' })
    .filter((name) => /\.[cm]?[jt]sx?$/.test(name))
    .map((name) => `${folder}/${name.replaceAll('\\', '/')}`)
    .map((path) => ({ path, text: readFileSync(root + path, 'utf8') })),
);

/** Every import that its part may not make. */
function crossings({ path, text }: Source): string[] {
  const part = partOf(path) as string;
  // As the formatter writes them. What names no file outright cannot be checked, so it is allowed nowhere.
  const imports = [
    ...text.matchAll(/(?<!['"])\bfrom\s+'(?<name>[^']+)'(?=;| with )/g),
    ...text.matchAll(/^import '(?<name>[^']+)'/gm),
    ...text.matchAll(/\bimport\(\s*'?(?<name>[^')]*)/g),
    ...text.matchAll(/\b(?<name>import\.meta\.glob\w*)/g),
    ...text.matchAll(/\bnew URL\(\s*'?(?<name>[^',)]*)/g),
  ];
  return imports.flatMap((found) => {
    const name = found.groups?.name as string;
    const target = name.startsWith('.') ? posix.join(posix.dirname(path), name) : name;
    const other = name.startsWith('.') ? (partOf(target) ?? target) : target;
    const statement =
      text
        .slice(0, found.index)
        .split(/;\n|\n\n/)
        .at(-1) ?? '';
    const onlyTypes = /^\s*(?:\/\/.*\n)*\s*(?:import|export) type\b/.test(statement);
    const allowed = MAY_IMPORT[part]?.some((one) =>
      one.startsWith('type ') ? onlyTypes && within(other, one.slice(5)) : within(other, one) || target === one,
    );
    return allowed || other === part ? [] : [`${path} imports ${name}`];
  });
}

/** Every use of what may differ between two machines or two moments. */
function differences({ path, text }: Source): string[] {
  // Whole lines of comment only: what stands after code is checked too, which only makes it stricter.
  const code = text.replace(/^\s*(?:\/\*[\s\S]*?\*\/|\/\/.*)$/gm, '');
  const used = [...code.matchAll(/\bMath\b(?:\.(\w+))?/g)].filter((match) => !EXACT.includes(match[1] ?? ''));
  const others = [...code.matchAll(/\b(?:Date|Intl|performance|crypto|localeCompare|toLocale\w*)\b|\*\*/g)];
  return [...used, ...others].map((match) => `${path} uses ${match[0]}`);
}

describe('the borders', () => {
  it('are drawn for every folder', () => {
    expect([...folders, ...foldersIn('client/'), ...foldersIn('studio/')].sort()).toEqual(
      Object.keys(MAY_IMPORT).sort(),
    );
  });

  it('are kept by every import', () => {
    expect(sources.length).toBeGreaterThan(20);
    expect(sources.flatMap(crossings)).toEqual([]);
  });

  it('keep the picture and the page out of what is on the screen and where it stands', () => {
    // A test in Node asks both about every screen (hud.test.ts, journey.test.ts).
    const needs: Readonly<Record<string, readonly string[]>> = {
      'client/hud/what.ts': ['../../rules/hex.ts'],
      'client/hud/boss.ts': ['../../content/units.ts', '../../rules/deeds.ts'],
      'client/hud/where.ts': ['./near.ts'],
      'client/hud/near.ts': [],
      'client/hud/foes.ts': ['../../content/units.ts'],
      'client/hud/title.ts': ['../ui/title-words.ts', './where.ts'],
      'client/hud/journey.ts': [
        ...['../../content/grades.ts', '../../content/lamps.ts', '../ui/journey-words.ts', '../ui/title-words.ts'],
        ...['./foes.ts', './what.ts'],
      ],
      'client/hud/journey-where.ts': ['./where.ts'],
    };
    const pure = sources.filter(({ path }) => path in needs);
    expect(pure).toHaveLength(Object.keys(needs).length);
    for (const { path, text } of pure) {
      const needed = [...text.matchAll(/^import (?!type )[^;]*from '([^']+)'/gm)].map(([, name]) => name);
      expect({ path, needed }).toEqual({ path, needed: needs[path] });
      expect(text).not.toMatch(/\b(?:document|window)\./);
    }
  });

  it('keep every level but the first out of the script a phone waits for', () => {
    // From the page's own script along every import that is made at once. What only gives types is gone in the build.
    const reached = new Set<string>();
    const asked: string[] = [];
    const follow = (path: string): void => {
      if (reached.has(path)) return;
      reached.add(path);
      const { text = '' } = sources.find((source) => source.path === path) ?? {};
      const at = (name = '') => posix.join(posix.dirname(path), name);
      for (const [statement, name] of text.matchAll(/^(?:import|export)\b[^;]*?from\s+'(\.[^']+)'/gm))
        if (!/^\w+ type\b/.test(statement)) follow(at(name));
      for (const [, name] of text.matchAll(/\bimport\(\s*'(\.[^']+)'/g)) asked.push(`${path} asks for ${at(name)}`);
    };
    follow('client/main.ts');
    expect(reached.size, 'the imports are found').toBeGreaterThan(60);
    const levels = [...reached].filter((path) => within(path, 'content') && /level|file|first/.test(path));
    expect(levels.sort()).toEqual(['content/first.ts', 'content/levels/first.json']);
    // And all the others are in one file, which one place asks for.
    expect(asked.filter((one) => one.includes('content/'))).toEqual(['client/later.ts asks for content/levels.ts']);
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
    expect(cross('client/ui/panel.ts', "import { connect } from '@toheplay/game-sdk';")).toBe(1);
    expect(cross('client/ui/panel.ts', "// Words.\nimport type { Locale } from '@toheplay/game-sdk';")).toBe(0);
    expect(cross('client/ui/panel.ts', "const all = import.meta.glob('../scene/*.ts');")).toBe(1);
    expect(cross('client/ui/panel.ts', "new Worker(new URL('../save.ts', import.meta.url));")).toBe(1);
    expect(cross('client/game.ts', "import { drawSketch } from '../sketch/draw.ts';")).toBe(1);
    expect(cross('client/game.ts', "import { playerOf } from '../bots/player.ts';")).toBe(1);
    expect(cross('bots/player.ts', "import { readFileSync } from 'node:fs';")).toBe(1);
    expect(cross('client/game.ts', "import { check } from '../studio/draft/check.ts';")).toBe(1);
    expect(cross('rules/level.ts', "import type { Tried } from '../studio/draft/finished.ts';")).toBe(1);
    expect(cross('studio/draft/check.ts', "import { el } from '../../client/ui/dom.ts';")).toBe(1);
    expect(cross('studio/panels/waves.ts', "import { drawHud } from '../../client/hud/hud.ts';")).toBe(1);
    expect(cross('studio/shelf.ts', "import { shelfAt } from '../tools/shelf.ts';")).toBe(1);
    expect(cross('client/scene/towers/arrow.ts', "import { UNIT } from '../../../rules/hex.ts';")).toBe(0);
  });

  it('leave the talk with the server to one file of the Studio', () => {
    const talks = sources.filter(({ path, text }) => within(path, 'studio') && /\bfetch\(/.test(text));
    expect(talks.map(({ path }) => path)).toEqual(['studio/shelf.ts']);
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

// The build leaves out parts of Three.js's shaders that the game does not use (vite.config.ts). What a page is built with
// for the other tests has them all, so this looks into the shaders themselves: a missing part would draw nothing.
import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { ShaderChunk, ShaderLib } from 'three';
import { describe, expect, it } from 'vitest';
import { LEFT_OUT } from '../vite.config.ts';

/** The shader behind each material the game may make. One with a shader of its own takes in what its text names. */
const SHADER_OF: Readonly<Record<string, keyof typeof ShaderLib | 'own'>> = {
  MeshBasicMaterial: 'basic',
  MeshLambertMaterial: 'lambert',
  ShaderMaterial: 'own',
};
/** What Three.js draws by itself: shadows, a background. */
const ALWAYS = ['depth', 'distance', 'shadow', 'background', 'backgroundCube', 'cube'] as const;

const client = fileURLToPath(new URL('../client/', import.meta.url));
const sources = readdirSync(client, { recursive: true, encoding: 'utf8' })
  .filter((name) => name.endsWith('.ts'))
  .map((name) => readFileSync(client + name, 'utf8'));

type Shader = keyof typeof ShaderLib;
const included = (text: string): string[] => [...text.matchAll(/#include <(\w+)>/g)].map(([, name]) => name as string);
/** Every part a shader takes in, and what these take in themselves. */
function partsOf(text: string, found = new Set<string>()): Set<string> {
  for (const name of included(text)) {
    if (found.has(name)) continue;
    found.add(name);
    partsOf(ShaderChunk[name as keyof typeof ShaderChunk] ?? '', found);
  }
  return found;
}
/** The parts of a whole shader, with the two texts it begins with. */
function partsOfShader(name: Shader): Set<string> {
  const { vertexShader = '', fragmentShader = '' } = ShaderLib[name] ?? {};
  const itself = Object.entries(ShaderChunk).filter(([, text]) => text === vertexShader || text === fragmentShader);
  return new Set([...itself.map(([part]) => part), ...partsOf(vertexShader + fragmentShader)]);
}

describe('the shaders in the build', () => {
  const made = new Set(sources.flatMap((text) => [...text.matchAll(/\bnew (\w*Material)\(/g)].map(([, name]) => name)));

  it('are known for every material the game makes', () => {
    expect([...made].sort()).toEqual(Object.keys(SHADER_OF).sort());
  });

  it('are not needed for what Three.js gives a material of its own when it gets none', () => {
    const own = /\bnew (Sprite|Points|Line\w*)\(/g;
    expect(sources.flatMap((text) => [...text.matchAll(own)].map(([, name]) => name))).toEqual([]);
  });

  it('have all their parts', () => {
    const library = [...Object.values(SHADER_OF).filter((name) => name !== 'own'), ...ALWAYS].map((name) => ({
      name: name as string,
      parts: partsOfShader(name as Shader),
    }));
    const own = { name: "the game's own text", parts: partsOf(sources.join('\n')) };
    for (const { name, parts } of [...library, own]) {
      expect(parts.size, name).toBeGreaterThan(0);
      expect(
        LEFT_OUT.filter((part) => parts.has(part)),
        name,
      ).toEqual([]);
    }
  });

  it('would miss them, were one of the others used', () => {
    const others = (Object.keys(ShaderLib) as Shader[]).filter(
      (name) => !ALWAYS.some((one) => one === name) && !Object.values(SHADER_OF).includes(name),
    );
    // `equirect` is small, and Three.js may use it by itself for a sky.
    const missing = others.filter((name) => LEFT_OUT.some((part) => partsOfShader(name).has(part)));
    expect(missing.sort()).toEqual(others.filter((name) => name !== 'equirect').sort());
    const theirs = new Set(others.flatMap((name) => [...partsOfShader(name)]));
    expect(LEFT_OUT.filter((part) => !theirs.has(part))).toEqual([]);
  });
});

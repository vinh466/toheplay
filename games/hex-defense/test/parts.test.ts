// The build leaves out whole parts of Three.js that the game does not use (vite.config.ts), and the pages of the other
// tests have them all. So this draws a land's kind of picture with and without them, and asks what each told WebGL.
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import * as whole from 'three';
import { afterAll, describe, expect, it } from 'vitest';
import { PARTS_LEFT_OUT, withoutParts } from '../vite.config.ts';
import { sources } from './sources.ts';

type Three = typeof whole;

const file = fileURLToPath(new URL('../node_modules/three/build/three.module.js', import.meta.url));
const source = readFileSync(file, 'utf8');
const fail = (name: string): never => {
  throw new Error(`three has no ${name}`);
};
const folder = mkdtempSync(join(tmpdir(), 'hex-defense-parts-'));
afterAll(() => rmSync(folder, { recursive: true }));

/** Three.js as the build has it, on the same core, which both ask for shapes and paints. */
async function trimmed(): Promise<Three> {
  const core = pathToFileURL(join(file, '../three.core.js')).href;
  const own = join(folder, 'three.mjs');
  writeFileSync(own, withoutParts(source, fail).replaceAll("'./three.core.js'", `'${core}'`));
  return (await import(/* @vite-ignore */ pathToFileURL(own).href)) as Three;
}

/** Stands for WebGL: it takes everything, and writes down what it was told. */
function createCard() {
  const told: string[] = [];
  const answers: Readonly<Record<string, (...given: readonly unknown[]) => unknown>> = {
    getContextAttributes: () => ({}),
    getExtension: () => null,
    getShaderPrecisionFormat: () => ({ precision: 23, rangeMin: 127, rangeMax: 127 }),
    getShaderInfoLog: () => '',
    getProgramInfoLog: () => '',
    // Three.js asks for both sizes and texts.
    getParameter: (what) =>
      what === 'VERSION' ? 'WebGL 2.0' : ['VIEWPORT', 'SCISSOR_BOX'].includes(what as string) ? [0, 0, 8, 8] : 16,
    getProgramParameter: (_, what) => (what === 'LINK_STATUS' ? true : 0),
    getShaderParameter: () => true,
    checkFramebufferStatus: () => 'FRAMEBUFFER_COMPLETE',
    isContextLost: () => false,
  };
  const context = new Proxy(
    {},
    {
      get: (_, name: string) =>
        // Names in capitals are its numbers.
        /^[A-Z][A-Z\d_]*$/.test(name)
          ? name
          : (...given: readonly unknown[]) => {
              // What it is asked changes no picture.
              if (!name.startsWith('get')) told.push(`${name} ${given.filter((one) => typeof one !== 'object')}`);
              return answers[name]?.(...given) ?? (name.startsWith('create') ? {} : undefined);
            },
    },
  );
  return { told, context: context as WebGL2RenderingContext };
}

/** A small likeness of what the game draws: ground in sun and shadow, a crowd, a light, and a layer over it. */
function draw({ WebGLRenderer }: Three): readonly string[] {
  const { told, context } = createCard();
  const canvas = Object.assign(new EventTarget(), { width: 8, height: 8, style: {} }) as unknown as HTMLCanvasElement;
  const renderer = new WebGLRenderer({ canvas, context });
  renderer.shadowMap.enabled = true;
  renderer.toneMapping = whole.NeutralToneMapping;
  const scene = new whole.Scene();
  scene.background = new whole.Color('#123456');
  const sun = new whole.DirectionalLight();
  sun.castShadow = true;
  sun.position.set(1, 2, 3);
  const ground = new whole.Mesh(new whole.PlaneGeometry(), new whole.MeshLambertMaterial());
  ground.castShadow = ground.receiveShadow = true;
  const crowd = new whole.InstancedMesh(new whole.BoxGeometry(), new whole.MeshBasicMaterial({ transparent: true }), 3);
  scene.add(sun, new whole.HemisphereLight(), ground, crowd);
  const camera = new whole.PerspectiveCamera();
  camera.position.z = 3;
  for (let i = 0; i < 2; i++) renderer.render(scene, camera);
  renderer.setSize(4, 4, false);
  renderer.render(scene, camera);
  renderer.dispose();
  return told;
}

describe('the parts of Three.js that are left out', () => {
  it('are all there to be left out, and nothing in the game asks for one', () => {
    expect(withoutParts(source, fail).length).toBeLessThan(source.length);
    expect(() => withoutParts(source.replace('class PMREMGenerator', 'class Other'), fail)).toThrow('PMREMGenerator');
    for (const { name, asked } of PARTS_LEFT_OUT)
      expect(
        sources.filter(({ text }) => asked.test(text)).map(({ name: own }) => own),
        name,
      ).toEqual([]);
  });

  it('are not missed by a picture: WebGL is told the same', async () => {
    const [full, less] = [draw(whole), draw(await trimmed())];
    expect(full.filter((one) => one.startsWith('draw')).length).toBeGreaterThan(5);
    expect(less).toEqual(full);
  });

  it('say so when they are asked for', async () => {
    const { PMREMGenerator } = await trimmed();
    expect(() => new PMREMGenerator({} as whole.WebGLRenderer)).toThrow('left out');
  });
});

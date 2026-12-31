// Enemies and towers as small pictures for the HUD, each taken once from its model when it is first asked for: who is
// told to come is who comes, and what a button shows is what will stand there.
import {
  type BufferGeometry,
  DirectionalLight,
  HemisphereLight,
  type Material,
  Mesh,
  NoToneMapping,
  OrthographicCamera,
  Scene,
  type WebGLRenderer,
} from 'three';
import { FORMS, type FormId } from '../../content/forms.ts';
import { ENEMIES, type EnemyKind, TOWERS, type TowerKind } from '../../content/units.ts';
import { plain } from '../scene/enemies/plain.ts';
import { type Drawn, hasForms, lookOf } from '../scene/formed.ts';
import { ENEMY_LOOKS } from '../scene/looks.ts';
import { createMaterials } from '../scene/materials.ts';
import { createPalette } from '../scene/paints.ts';
import type { Pieces } from '../scene/pieces.ts';

/** Dots of a picture's side: more than any glass shows it with. */
const SIDE = 192;
/**
 * How many of the enemy's own lengths half a picture is: a large one looks larger than a small one, none is tiny, and the
 * largest leaves room for its number beside it.
 */
const seenBy = (size: number) => Math.max(1.42, 1.05 / (0.24 + size));

export interface Studio {
  /**
   * An enemy by its kind, a tower by its kind and level (`arrow0`), or by its last form (`owl`). Before the models are
   * there: nothing for a tower, nor for a form before its look is, and a plain shape for an enemy.
   */
  of(key: string): HTMLCanvasElement | undefined;
  /** The models to take towers from. */
  dress(pieces: Pieces): void;
  /** What was taken is lost. */
  forget(): void;
  dispose(): void;
}

interface Sitter {
  readonly parts: readonly { readonly model: BufferGeometry; readonly at: number }[];
  readonly material: Material;
  readonly turn: number;
  /** Half of what the picture shows, in the model's own lengths. */
  readonly half: number;
  /** To be given back with it. */
  readonly done?: { dispose(): void };
}

const towerWith = (form: FormId): Drawn => ({ kind: FORMS[form].of, level: TOWERS[FORMS[form].of].length - 1, form });
/** `arrow0` */
const towerAt = (key: string): Drawn => ({ kind: key.slice(0, -1) as TowerKind, level: Number(key.slice(-1)) });

export function createStudio(renderer: WebGLRenderer): Studio {
  const scene = new Scene();
  const palette = createPalette();
  palette.paint('day', 'day', 0, 'green');
  const materials = createMaterials(palette, { value: 1 });
  const sun = new DirectionalLight('#fff4e0', 2.6);
  sun.position.set(-0.55, 0.75, 1);
  scene.add(sun, new HemisphereLight('#ffffff', '#998fb0', 2.1));
  const camera = new OrthographicCamera(-1, 1, 1, -1, -20, 20);
  const pictures = new Map<string, HTMLCanvasElement>();
  let pieces: Pieces | undefined;
  /** Kept to the end: with the last of them its shader would go, and the next monster would need it again. */
  const walking: Material[] = [];

  function sitterOf(key: string): Sitter | undefined {
    if (key in ENEMIES) {
      const { paint, size } = ENEMY_LOOKS[key as EnemyKind];
      const monster = pieces?.monsters[key as EnemyKind];
      const look = { turn: 0.5, half: seenBy(size) };
      if (!monster) return { ...look, parts: [{ model: plain(paint), at: 0 }], material: materials.smooth };
      // As it begins a round of its walk: without a `pose` a shape is at the first moment.
      const moves = monster.moves();
      const material = materials.walking(moves);
      walking.push(material);
      const model = monster.shape();
      model.setDrawRange(0, monster.near);
      return { ...look, parts: [{ model, at: 0 }], material, done: moves };
    }
    const isForm = key in FORMS;
    if (!pieces || !(isForm ? hasForms() : key.slice(0, -1) in TOWERS)) return undefined;
    const form = lookOf(isForm ? towerWith(key as FormId) : towerAt(key));
    if (!form) return undefined;
    const parts = [{ model: form.stands(pieces), at: 0 }];
    if (form.turns) parts.push({ model: form.turns.model(pieces), at: form.turns.at });
    return { parts, material: materials.stone, turn: 0.6, half: Math.max(0.95, 0.35 + form.top * 0.52) };
  }

  function take({ parts, material, turn, half, done }: Sitter): HTMLCanvasElement {
    const meshes = parts.map(({ model, at }) => {
      const mesh = new Mesh(model, material);
      mesh.position.set(0, at * Math.cos(0.35), at * Math.sin(0.35));
      mesh.rotation.set(0.35, turn, 0);
      return mesh;
    });
    scene.add(...meshes);
    camera.left = -half;
    camera.right = half;
    // Its feet are near the lower edge.
    camera.bottom = -half * 0.35;
    camera.top = half * 1.65;
    camera.updateProjectionMatrix();

    const { toneMapping } = renderer;
    renderer.toneMapping = NoToneMapping;
    const dots = renderer.getPixelRatio();
    const { width, height } = renderer.domElement;
    // Taken on the layer itself, which is drawn anew right after: a picture of its own would not be smooth at its edges.
    const side = Math.min(SIDE * 2, width, height);
    renderer.setViewport(0, 0, side / dots, side / dots);
    renderer.render(scene, camera);
    const picture = document.createElement('canvas');
    picture.width = picture.height = SIDE;
    const pen = picture.getContext('2d');
    if (pen) pen.imageSmoothingQuality = 'high';
    pen?.drawImage(renderer.domElement, 0, height - side, side, side, 0, 0, SIDE, SIDE);
    renderer.setViewport(0, 0, width / dots, height / dots);
    renderer.toneMapping = toneMapping;
    scene.remove(...meshes);
    for (const { model } of parts) model.dispose();
    done?.dispose();
    return picture;
  }

  return {
    of(key) {
      const known = pictures.get(key);
      if (known) return known;
      const sitter = sitterOf(key);
      if (!sitter) return undefined;
      const picture = take(sitter);
      pictures.set(key, picture);
      return picture;
    },
    dress(next) {
      pieces = next;
      pictures.clear();
    },
    forget: () => pictures.clear(),
    dispose() {
      for (const each of walking) each.dispose();
      materials.dispose();
      palette.dispose();
    },
  };
}

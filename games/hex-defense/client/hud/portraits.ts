// The enemies as small pictures for the HUD, taken once from their models, so that who is told to come is who comes.
import {
  DirectionalLight,
  HemisphereLight,
  Mesh,
  NoToneMapping,
  OrthographicCamera,
  Scene,
  type WebGLRenderer,
} from 'three';
import { ENEMIES, type EnemyKind } from '../../content/units.ts';
import { ENEMY_LOOKS } from '../scene/looks.ts';
import { createMaterials } from '../scene/materials.ts';
import { createPalette } from '../scene/paints.ts';

/** Dots of a picture's side: more than any glass shows it with. */
const SIDE = 192;
/** How many of the enemy's own lengths half a picture is: a large one looks larger than a small one, and none is tiny. */
const seenBy = (size: number) => 1.05 / (0.24 + size);

export function takePortraits(renderer: WebGLRenderer): ReadonlyMap<EnemyKind, HTMLCanvasElement> {
  const scene = new Scene();
  const palette = createPalette();
  palette.paint('day', 'day', 0, 'green');
  const materials = createMaterials(palette, { value: 1 });
  const sun = new DirectionalLight('#fff4e0', 2.6);
  sun.position.set(-0.55, 0.75, 1);
  scene.add(sun, new HemisphereLight('#ffffff', '#998fb0', 2.1));
  const camera = new OrthographicCamera(-1, 1, 1, -1, -20, 20);
  const { toneMapping } = renderer;
  renderer.toneMapping = NoToneMapping;
  const dots = renderer.getPixelRatio();
  const { width, height } = renderer.domElement;
  // Taken on the layer itself, which is drawn anew right after: a picture of its own would not be smooth at its edges.
  const side = Math.min(SIDE * 2, width, height);
  renderer.setViewport(0, 0, side / dots, side / dots);

  const pictures = new Map<EnemyKind, HTMLCanvasElement>();
  for (const kind of Object.keys(ENEMIES) as EnemyKind[]) {
    const { model, size } = ENEMY_LOOKS[kind];
    const mesh = new Mesh(model(), materials.smooth);
    mesh.rotation.set(0.35, 0.5, 0);
    const half = seenBy(size);
    camera.left = -half;
    camera.right = half;
    // Its feet are near the lower edge.
    camera.bottom = -half * 0.35;
    camera.top = half * 1.65;
    camera.updateProjectionMatrix();
    scene.add(mesh);
    renderer.render(scene, camera);
    scene.remove(mesh);
    mesh.geometry.dispose();
    const picture = document.createElement('canvas');
    picture.width = picture.height = SIDE;
    const pen = picture.getContext('2d');
    if (pen) pen.imageSmoothingQuality = 'high';
    pen?.drawImage(renderer.domElement, 0, height - side, side, side, 0, 0, SIDE, SIDE);
    pictures.set(kind, picture);
  }
  renderer.setViewport(0, 0, width / dots, height / dots);
  renderer.toneMapping = toneMapping;
  materials.dispose();
  palette.dispose();
  return pictures;
}

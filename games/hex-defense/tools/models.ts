// `models`: the monsters of the free pack that are kept here, who wears which, and for each that is free the row that
// tools/monsters.ts wants of it. Which paint a part wears, and how far a round of its walk goes, is for a person to say.
import { readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { NodeIO } from '@gltf-transform/core';
import { MONSTERS } from './monsters.ts';

const FOLDER = fileURLToPath(new URL('../assets/source/quaternius-monsters/', import.meta.url));

for (const name of readdirSync(FOLDER).sort()) {
  const file = name.replace('.glb', '');
  const worn = Object.entries(MONSTERS).find(([, source]) => source.file === file);
  if (worn) {
    console.log(`${file}: worn by ${worn[0]}`);
    continue;
  }
  const root = (await new NodeIO().read(`${FOLDER}${name}`)).getRoot();
  const parts = new Set(
    root.listMeshes().flatMap((mesh) => mesh.listPrimitives().map((part) => part.getMaterial()?.getName() ?? '')),
  );
  const own = [...parts].filter((part) => !part.startsWith('Eye_')).map((part) => `${part}: '<paint>'`);
  const clips = root.listAnimations().map((clip) => clip.getName().split('|').at(-1));
  const walk = ['Walk', 'Run', 'Flying_Idle'].find((clip) => clips.includes(clip));
  console.log(`${file}: free. Its clips: ${clips.join(', ')}
    file: '${file}',
    walk: '${walk}',
    fall: 'Death',
    reach: 1.1,
    stride: 1.7,
    near: 800,
    far: 280,
    wears: { ...EYES, ${own.join(', ')} },`);
}

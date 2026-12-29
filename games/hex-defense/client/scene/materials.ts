// How things take light: what the shapes are made of, what is flat, and what only glows.
import {
  AdditiveBlending,
  CanvasTexture,
  type Material,
  MeshBasicMaterial,
  MeshLambertMaterial,
  SRGBColorSpace,
} from 'three';
import { COLUMNS, type Palette, ROWS } from './paints.ts';
import { GLOW_COLOURS } from './shapes.ts';

/** The lamps' strength, 0 to 1, shared by everything that glows. */
export interface Lamps {
  value: number;
}

export interface Materials {
  /** The land and what is built: every face is flat. They take sun and shadow, and a part may glow as the lamps do. */
  readonly stone: Material;
  /** The same for round bodies. */
  readonly smooth: Material;
  /** One colour, whatever the light: health, shots. */
  readonly flat: Material;
  /** A soft round light on top of what is there. */
  readonly glowing: Material;
  /** The same shape, as a shadow on the ground. */
  readonly shade: Material;
}

/** A soft round light, for halos and for the pools of lamplight on the ground. */
function glowTexture(): CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 64;
  const pen = canvas.getContext('2d');
  if (pen) {
    const light = pen.createRadialGradient(32, 32, 0, 32, 32, 32);
    light.addColorStop(0, '#fff');
    light.addColorStop(0.35, '#666');
    light.addColorStop(1, '#000');
    pen.fillStyle = light;
    pen.fillRect(0, 0, 64, 64);
  }
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  return texture;
}

/** Colours a shape from the picture of colours, by the column and the shade each corner names. */
function paintedBy(palette: Palette, lamps: Lamps, flatShading: boolean): MeshLambertMaterial {
  const material = new MeshLambertMaterial({ flatShading });
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, { palette: { value: palette.image }, lamps, glows: { value: GLOW_COLOURS } });
    const across = `(tone.x + 0.5) / ${COLUMNS}.0`;
    const down = `(tone.y + 0.5) / ${ROWS}.0`;
    shader.vertexShader = `attribute vec4 tone;
uniform vec3 glows[${GLOW_COLOURS.length}];
varying vec2 vTone;
varying vec3 vGlow;
${shader.vertexShader}`.replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>\nvTone = vec2(${across}, ${down});\nvGlow = glows[int(tone.z + 0.5)];`,
    );
    shader.fragmentShader = `uniform sampler2D palette;
uniform float lamps;
varying vec2 vTone;
varying vec3 vGlow;
${shader.fragmentShader}`
      .replace(
        '#include <color_fragment>',
        '#include <color_fragment>\ndiffuseColor.rgb *= texture2D(palette, vTone).rgb;',
      )
      .replace(
        '#include <emissivemap_fragment>',
        '#include <emissivemap_fragment>\ntotalEmissiveRadiance += vGlow * lamps;',
      );
  };
  return material;
}

export function createMaterials(palette: Palette, lamps: Lamps): Materials & { dispose(): void } {
  const map = glowTexture();
  const soft = { map, transparent: true, depthWrite: false, toneMapped: false };
  const materials = {
    stone: paintedBy(palette, lamps, true),
    smooth: paintedBy(palette, lamps, false),
    flat: new MeshBasicMaterial({ toneMapped: false }),
    glowing: new MeshBasicMaterial({ ...soft, blending: AdditiveBlending }),
    shade: new MeshBasicMaterial({ alphaMap: map, transparent: true, depthWrite: false, opacity: 0.45 }),
  };
  return {
    ...materials,
    dispose() {
      for (const each of [...Object.values(materials), map]) each.dispose();
    },
  };
}

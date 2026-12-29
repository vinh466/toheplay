// How things take light: what the shapes are made of, what is flat, and what only glows.
import {
  AdditiveBlending,
  CanvasTexture,
  type Material,
  MeshBasicMaterial,
  MeshLambertMaterial,
  SRGBColorSpace,
} from 'three';

/** The lamps' strength, 0 to 1, shared by everything that glows. */
export interface Lamps {
  value: number;
}

export interface Materials {
  /** The shapes: they take sun and shadow, and a part may glow as the lamps do. */
  readonly lit: Material;
  /** One colour, whatever the light: health, shots. */
  readonly flat: Material;
  /** A soft round light on top of what is there. */
  readonly glowing: Material;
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

export function createMaterials(lamps: Lamps): Materials & { dispose(): void } {
  const lit = new MeshLambertMaterial({ vertexColors: true });
  lit.onBeforeCompile = (shader) => {
    shader.uniforms.lamps = lamps;
    shader.vertexShader = `attribute vec3 glow;\nvarying vec3 vGlow;\n${shader.vertexShader}`.replace(
      '#include <begin_vertex>',
      '#include <begin_vertex>\nvGlow = glow;',
    );
    shader.fragmentShader = `uniform float lamps;\nvarying vec3 vGlow;\n${shader.fragmentShader}`.replace(
      '#include <emissivemap_fragment>',
      '#include <emissivemap_fragment>\ntotalEmissiveRadiance += vGlow * lamps;',
    );
  };
  const flat = new MeshBasicMaterial({ toneMapped: false });
  const map = glowTexture();
  const glowing = new MeshBasicMaterial({
    map,
    blending: AdditiveBlending,
    transparent: true,
    depthWrite: false,
    toneMapped: false,
  });
  return {
    lit,
    flat,
    glowing,
    dispose() {
      for (const each of [lit, flat, glowing, map]) each.dispose();
    },
  };
}

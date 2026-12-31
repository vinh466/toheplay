// How things take light: what the shapes are made of, what is flat, and what only glows.
import {
  AdditiveBlending,
  CanvasTexture,
  Color,
  type Material,
  MeshBasicMaterial,
  MeshLambertMaterial,
  SRGBColorSpace,
  type Texture,
  Vector3,
  Vector4,
} from 'three';
import { LIT_AT, type Night, noNight } from './lightmap.ts';
import { COLUMNS, columnOf, isGround, type Palette, ROAD, ROWS } from './paints.ts';
import { SQRT3 } from './place.ts';
import { GLOW_COLOURS } from './shapes.ts';

/** The lamps' strength, 0 to 1, shared by everything that glows. */
export interface Lamps {
  value: number;
}

/** What the land wears, and what it can show on itself. It lies on every hill and slope as it should, and costs no draw. */
export interface Ground {
  readonly material: Material;
  /** The end of a tower's reach: where on the ground, and how far; 0 for none. The road inside it is lit. */
  readonly reach: Vector3;
  /** How far it would be with what one looks at; 0 for nothing. A line of dashes, for it is not so yet. */
  readonly wider: { value: number };
  /** The cells one that lights would light: the middle one, and the squares of two reaches in cells, as above. */
  readonly lights: Vector4;
  /** The chosen block: the middle of its top, and 1; 0 for none. */
  readonly lift: Vector4;
  readonly ink: Color;
}

export interface Materials {
  readonly ground: Ground;
  /** What is built: every face is flat. They take sun and shadow, and a part may glow as the lamps do. */
  readonly stone: Material;
  /** The same, for what is not there yet. */
  readonly pale: Material;
  /** The same for round bodies. */
  readonly smooth: Material;
  /** The same for one that moves by its table (monsters.ts), as each of a crowd says by its `pose`. */
  walking(moves: Texture): Material;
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

/** The colour of the lit road and of the line where a reach ends. */
const LIT = new Color('#ffd98a');
const LINE = new Color('#ffffff');

const either = (columns: readonly number[]): string => columns.map((column) => `column == ${column}.0`).join(' || ');
const GROUND = either([...Array(COLUMNS).keys()].filter(isGround));
// What is said of a shader stands before it: inside, it would travel to every player.

/**
 * How the night looks, for what is lit so much and so warm. The dark is moonlight: blue, deep and never black; and snow
 * gives back so much of the moon that it would look lit, so what is bright loses more. Lamplight brings back the colours
 * of the day (`own`), only dimmer, and lays gold on them near the lamp. A little of its glow hangs in the air too, so
 * what is dark by itself is seen in it. `falls` is how much light falls on the face, so hills and trees keep their shape
 * in both. What glows by itself, an enemy's eyes too, is not dimmed; eyes even stand out.
 */
const BY_NIGHT = `
vec3 byNight(vec3 colour, vec3 own, float falls, vec2 seen) {
  float grey = dot(colour, vec3(0.3, 0.59, 0.11));
  vec3 inDark = mix(vec3(grey), colour, 0.55) * vec3(0.7, 0.78, 1.28) / (1.0 + 1.8 * grey);
  vec3 gold = mix(vec3(0.94, 0.98, 0.95), vec3(1.42, 0.98, 0.52), seen.y * sqrt(seen.y));
  vec3 inLight = own * falls * gold * mix(0.44, 1.4, seen.y) + vec3(0.02, 0.014, 0.008);
  return mix(colour, mix(inDark, inLight, seen.x), dark);
}
`;
const DARKENED = `#if defined(LAND) || defined(DIMS)
if (dark > 0.0) {
#ifdef LAND
  vec2 seen = litAt(vSpot.xz);
  vec3 glow = totalEmissiveRadiance;
#else
  vec2 seen = vSeen;
  vec3 glow = totalEmissiveRadiance * (1.0 + 1.2 * dark * (1.0 - seen.x));
#endif
  vec3 here = outgoingLight - totalEmissiveRadiance;
  float falls = dot(here, vec3(1.0)) / max(dot(diffuseColor.rgb, vec3(1.0)), 0.01);
  outgoingLight = byNight(here, worn * texture2D(byDay, vTone).rgb, falls, seen) + glow;
}
#endif
`;
/**
 * For the land alone: where a dot is, and what is shown there. What stands on the ground shows nothing.
 *
 * `lights`: `whole` is the cell of a dot and `off` its place in it. `edge` is how near a side is behind which it is
 * otherwise, for each of the two reaches; the second is drawn by dashes, one for each side.
 * `lift`: how fast a value changes from dot to dot is only known where all neighbours ask, so `dot_` is no further in.
 * Only the block is as high as it asks, and only what is within its cell.
 */
const SHOWN = `${DARKENED}#ifdef LAND
float column = floor(vTone.x * ${COLUMNS}.0);
if (lights.z > 0.0) {
  vec3 at = vec3(vSpot.x / ${SQRT3} - vSpot.z / 3.0, vSpot.z / 1.5, 0.0);
  at.z = -at.x - at.y;
  vec3 whole = floor(at + 0.5);
  vec3 miss = abs(whole - at);
  if (miss.x > miss.y && miss.x > miss.z) whole.x = -whole.y - whole.z;
  else if (miss.y > miss.z) whole.y = -whole.x - whole.z;
  vec2 off = vSpot.xz - vec2(${SQRT3} * (whole.x + whole.y * 0.5), 1.5 * whole.y);
  vec2 from = whole.xy - lights.xy;
  vec2 mine = step(vec2(squareOf(from)), lights.zw + 0.01);
  vec2 edge = vec2(1.0);
  for (int i = 0; i < 6; i++) {
    float turn = float(i) * 1.0471976;
    vec2 way = vec2(cos(turn), sin(turn));
    vec2 beside = i == 0 ? vec2(1, 0) : i == 1 ? vec2(0, 1) : i == 2 ? vec2(-1, 1) : i == 3 ? vec2(-1, 0) : i == 4 ? vec2(0, -1) : vec2(1, -1);
    vec2 theirs = step(vec2(squareOf(from + beside)), lights.zw + 0.01);
    float near = ${SQRT3 / 2} - dot(off, way);
    edge.x = min(edge.x, theirs.x == mine.x ? 1.0 : near);
    edge.y = min(edge.y, theirs.y == mine.y || abs(dot(off, vec2(-way.y, way.x))) > 0.29 ? 1.0 : near);
  }
  float dot_ = fwidth(vSpot.x) + fwidth(vSpot.z) * 0.5;
  if (${either([ROAD, columnOf('deck')])}) outgoingLight = mix(outgoingLight, outgoingLight * 0.5 + lit * 0.6, mine.x);
  if (${GROUND}) {
    outgoingLight = mix(outgoingLight, lit * 1.15, 1.0 - smoothstep(dot_ * 1.1, dot_ * 2.0, edge.y));
    outgoingLight = mix(outgoingLight, line, 0.8 * (1.0 - smoothstep(dot_ * 0.8, dot_ * 1.7, edge.x)));
  }
}
if (reach.z > 0.0) {
  float away = distance(vSpot.xz, reach.xy);
  float dot_ = fwidth(away);
  if (${either([ROAD, columnOf('deck')])}) outgoingLight = mix(outgoingLight, outgoingLight * 0.5 + lit * 0.6, 1.0 - smoothstep(reach.z - dot_, reach.z, away));
  if (${GROUND}) outgoingLight = mix(outgoingLight, line, 0.7 * (1.0 - smoothstep(dot_ * 0.7, dot_ * 1.7, abs(away - reach.z))));
  if (wider > 0.0 && ${GROUND}) {
    float along = fract(atan(vSpot.z - reach.y, vSpot.x - reach.x) * 6.3662);
    float isDash = smoothstep(0.0, 0.06, along) * (1.0 - smoothstep(0.56, 0.62, along));
    outgoingLight = mix(outgoingLight, lit * 1.15, isDash * (1.0 - smoothstep(dot_ * 1.1, dot_ * 2.1, abs(away - wider))));
  }
}
if (lift.w > 0.0) {
  vec2 off = vSpot.xz - lift.xz;
  float side = max(abs(off.x), max(abs(off.x * 0.5 + off.y * 0.8660254), abs(off.x * 0.5 - off.y * 0.8660254)));
  float dot_ = fwidth(side);
  if (side < 0.9 && vSpot.y > lift.y - 0.9) {
    float isTop = step(lift.y - 0.06, vSpot.y) * step(vSpot.y, lift.y + 0.06);
    outgoingLight = outgoingLight * 1.3 + ink * mix(0.22 * smoothstep(-0.6, 0.0, vSpot.y - lift.y), 0.12, isTop);
    outgoingLight = mix(outgoingLight, ink, isTop * smoothstep(0.815 - dot_, 0.815, side));
  }
}
#endif
#include <opaque_fragment>`;

/**
 * A corner that follows its bones: two of them, each between two moments. A line of a bone's matrix is a dot of the
 * table.
 */
const FOLLOWS = `#ifdef WALKS
uniform highp sampler2D moves;
attribute float pose;
attribute vec4 bones;
vec4 lineOf(float bone, int line) {
  ivec2 at = ivec2(int(pose), int(bone + 0.5) * 3 + line);
  return mix(texelFetch(moves, at, 0), texelFetch(moves, at + ivec2(1, 0), 0), fract(pose));
}
vec4 follow(int line) {
  return mix(lineOf(bones.y, line), lineOf(bones.x, line), bones.z / 255.0);
}
#endif
`;
const TURNED = `#include <beginnormal_vertex>
#ifdef WALKS
vec4 lineX = follow(0);
vec4 lineY = follow(1);
vec4 lineZ = follow(2);
objectNormal = vec3(dot(lineX.xyz, objectNormal), dot(lineY.xyz, objectNormal), dot(lineZ.xyz, objectNormal));
#endif`;
const MOVED = `#include <begin_vertex>
#ifdef WALKS
transformed = vec3(dot(lineX, vec4(position, 1.0)), dot(lineY, vec4(position, 1.0)), dot(lineZ, vec4(position, 1.0)));
#endif`;

/**
 * Colours a shape from the picture of colours, by the column and the shade each corner names. `LAND`: with what the land
 * shows on itself; `DIMS`: all of it is as dark as the ground it stands on; `WALKS`: moved by its bones. `more` is what
 * that needs.
 */
function paintedBy(
  palette: Palette,
  lamps: Lamps,
  flatShading: boolean,
  as: readonly ('LAND' | 'DIMS' | 'WALKS')[] = [],
  more?: object,
): MeshLambertMaterial {
  const material = new MeshLambertMaterial({ flatShading });
  if (as.length > 0) material.defines = Object.fromEntries(as.map((name) => [name, '']));
  material.onBeforeCompile = (shader) => {
    Object.assign(
      shader.uniforms,
      { palette: { value: palette.image }, byDay: { value: palette.byDay }, lamps, glows: { value: GLOW_COLOURS } },
      more,
    );
    const across = `(tone.x + 0.5) / ${COLUMNS}.0`;
    const down = `(tone.y + 0.5) / ${ROWS}.0`;
    shader.vertexShader = `attribute vec4 tone;
uniform vec3 glows[${GLOW_COLOURS.length}];
varying vec2 vTone;
varying vec3 vGlow;
#ifdef LAND
varying vec3 vSpot;
#endif
#ifdef DIMS
${LIT_AT}varying vec2 vSeen;
#endif
${FOLLOWS}${shader.vertexShader}`
      .replace('#include <beginnormal_vertex>', TURNED)
      .replace(
        '#include <begin_vertex>',
        `${MOVED}
vTone = vec2(${across}, ${down});
vGlow = glows[int(tone.z + 0.5)];
#ifdef LAND
vSpot = (modelMatrix * vec4(transformed, 1.0)).xyz;
#endif
#ifdef DIMS
vSeen = vec2(1.0, 0.0);
#ifdef USE_INSTANCING
if (dark > 0.0) vSeen = litAt(instanceMatrix[3].xz);
#endif
#endif`,
      );
    shader.fragmentShader = `uniform sampler2D palette;
uniform float lamps;
varying vec2 vTone;
varying vec3 vGlow;
#ifdef LAND
varying vec3 vSpot;
uniform vec3 reach;
uniform float wider;
uniform vec4 lift;
uniform vec3 ink;
uniform vec3 lit;
uniform vec3 line;
uniform vec4 lights;
float squareOf(vec2 way) { return way.x * way.x + way.x * way.y + way.y * way.y; }
${LIT_AT}
#endif
#ifdef DIMS
uniform float dark;
varying vec2 vSeen;
#endif
#if defined(LAND) || defined(DIMS)
uniform sampler2D byDay;
${BY_NIGHT}
#endif
${shader.fragmentShader}`
      .replace(
        '#include <color_fragment>',
        '#include <color_fragment>\nvec3 worn = diffuseColor.rgb;\ndiffuseColor.rgb *= texture2D(palette, vTone).rgb;',
      )
      .replace(
        '#include <emissivemap_fragment>',
        '#include <emissivemap_fragment>\ntotalEmissiveRadiance += vGlow * lamps;',
      )
      .replace('#include <opaque_fragment>', SHOWN);
  };
  return material;
}

export function createMaterials(
  palette: Palette,
  lamps: Lamps,
  night: Night = noNight(),
): Materials & { dispose(): void } {
  const map = glowTexture();
  const soft = { map, transparent: true, depthWrite: false, toneMapped: false };
  // Not `new Vector4()`, whose last number is 1: a cell would be lit from the start.
  const [reach, lift, ink] = [new Vector3(), new Vector4(0, 0, 0, 0), new Color()];
  const lights = new Vector4(0, 0, 0, 0);
  const wider = { value: 0 };
  const shown = {
    reach: { value: reach },
    wider,
    lights: { value: lights },
    lift: { value: lift },
    ink: { value: ink },
  };
  const inks = { lit: { value: LIT }, line: { value: LINE } };
  const land = paintedBy(palette, lamps, true, ['LAND'], { ...shown, ...inks, ...night });
  const materials = {
    stone: paintedBy(palette, lamps, true),
    pale: Object.assign(paintedBy(palette, lamps, true), { transparent: true, opacity: 0.62 }),
    smooth: paintedBy(palette, lamps, false, ['DIMS'], night),
    flat: new MeshBasicMaterial({ toneMapped: false }),
    glowing: new MeshBasicMaterial({ ...soft, blending: AdditiveBlending }),
    shade: new MeshBasicMaterial({ alphaMap: map, transparent: true, depthWrite: false, opacity: 0.45 }),
  };
  return {
    ...materials,
    walking: (moves) => paintedBy(palette, lamps, false, ['DIMS', 'WALKS'], { ...night, moves: { value: moves } }),
    ground: { material: land, reach, wider, lights, lift, ink },
    dispose() {
      for (const each of [...Object.values(materials), land, map]) each.dispose();
    },
  };
}

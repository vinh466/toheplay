// How a night looks: what is written into the finished shaders of the land, of who walks on it, and of the sea. It comes
// with what paints where it is light (lighting.ts), for most of a game is by day, and a land by day never needs it.
import type { Material } from 'three';
import { GROUND, NIGHT_HERE, WAY } from './materials.ts';
import { SQRT3 } from './place.ts';

type Shader = Parameters<Material['onBeforeCompile']>[0];

// What is said of a shader stands before it: inside, it would travel to every player.

/** Tells how lit and how warm a place on the ground is. */
const LIT_AT = `uniform sampler2D litMap;
uniform vec4 litArea;
uniform float dark;
uniform float litTurn;
vec2 litAt(vec2 spot) {
  vec4 seen = texture2D(litMap, (spot - litArea.xy) * litArea.zw);
  vec2 now = mix(seen.ga, seen.rb, litTurn);
  return vec2(smoothstep(0.15, 0.85, now.x), now.y);
}
`;

/**
 * How the night looks, for what is lit so much and so warm. The dark is moonlight: blue, deep and never black; and snow
 * gives back so much of the moon that it would look lit, so what is bright loses more. Lamplight brings back the colours
 * of the day (`own`), only dimmer, and lays gold on them near the lamp. A little of its glow hangs in the air too, so
 * what is dark by itself is seen in it. `falls` is how much light falls on the face, so hills and trees keep their shape
 * in both. What glows by itself, an enemy's eyes too, is not dimmed; eyes even stand out.
 */
const BY_NIGHT = `uniform sampler2D byDay;
vec3 byNight(vec3 colour, vec3 own, float falls, vec2 seen) {
  float grey = dot(colour, vec3(0.3, 0.59, 0.11));
  vec3 inDark = mix(vec3(grey), colour, 0.55) * vec3(0.7, 0.78, 1.28) / (1.0 + 1.8 * grey);
  vec3 gold = mix(vec3(0.94, 0.98, 0.95), vec3(1.42, 0.98, 0.52), seen.y * sqrt(seen.y));
  vec3 inLight = own * falls * gold * mix(0.44, 1.4, seen.y) + vec3(0.02, 0.014, 0.008);
  return mix(colour, mix(inDark, inLight, seen.x), dark);
}
`;
/** `glow` is what shines by itself, and is not darkened. */
const darkened = (seen: string, glow: string) => `if (dark > 0.0) {
  vec2 seen = ${seen};
  vec3 glow = ${glow};
  vec3 here = outgoingLight - totalEmissiveRadiance;
  float falls = dot(here, vec3(1.0)) / max(dot(diffuseColor.rgb, vec3(1.0)), 0.01);
  outgoingLight = byNight(here, worn * texture2D(byDay, vTone).rgb, falls, seen) + glow;
}
`;
/**
 * `lights` is what a lamp would light: `whole` is the cell of a dot and `off` its place in it. `edge` is how near a side
 * is behind which it is otherwise, for each of the two reaches; the second is drawn by dashes, one for each side.
 * A cliff stands just where two cells meet, so all of it would be line: what looks to the side shows none (`isWall`). The
 * slanted rims of the cells do, for there the line runs.
 */
const CELLS = `if (lights.z > 0.0) {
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
  if (${WAY}) outgoingLight = mix(outgoingLight, outgoingLight * 0.5 + lit * 0.6, mine.x);
  bool isWall = abs(normalize(cross(dFdx(vSpot), dFdy(vSpot))).y) < 0.3;
  if (!isWall && (${GROUND})) {
    outgoingLight = mix(outgoingLight, lit * 1.15, 1.0 - smoothstep(dot_ * 1.1, dot_ * 2.0, edge.y));
    outgoingLight = mix(outgoingLight, line, 0.8 * (1.0 - smoothstep(dot_ * 0.8, dot_ * 1.7, edge.x)));
  }
}
`;

/** For the land each dot asks how lit it is; who walks on it is lit as the ground under their middle. */
export function darken(shader: Shader, isLand: boolean): void {
  if (!isLand)
    shader.vertexShader = `${LIT_AT}varying vec2 vSeen;
${shader.vertexShader}`.replace(
      '#include <project_vertex>',
      `#include <project_vertex>
vSeen = vec2(1.0, 0.0);
#ifdef USE_INSTANCING
if (dark > 0.0) vSeen = litAt(instanceMatrix[3].xz);
#endif`,
    );
  const before = isLand
    ? `${LIT_AT}uniform vec4 lights;
float squareOf(vec2 way) { return way.x * way.x + way.x * way.y + way.y * way.y; }
`
    : 'uniform float dark;\nvarying vec2 vSeen;\n';
  shader.fragmentShader = `${before}${BY_NIGHT}${shader.fragmentShader}`.replace(
    '#include <color_fragment>',
    '#include <color_fragment>\nvec3 worn = diffuseColor.rgb;',
  );
  shader.fragmentShader = isLand
    ? shader.fragmentShader.replace(NIGHT_HERE, darkened('litAt(vSpot.xz)', 'totalEmissiveRadiance') + CELLS)
    : shader.fragmentShader.replace(
        '#include <opaque_fragment>',
        `${darkened('vSeen', 'totalEmissiveRadiance * (1.0 + 1.2 * dark * (1.0 - vSeen.x))')}#include <opaque_fragment>`,
      );
}

/**
 * The sea has the sky's colour far out, so it grows no darker by night. Lamplight lies on it as on the land, but round:
 * there are no cells at sea.
 */
export function shine(shader: Shader): void {
  shader.fragmentShader = `${LIT_AT}${shader.fragmentShader}`.replace(
    NIGHT_HERE,
    'if (dark > 0.0) diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(1.9, 1.15, 0.6) + vec3(0.1, 0.045, 0.0), litAt(vSpot).y * dark);',
  );
}

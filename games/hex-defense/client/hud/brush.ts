// Draws soft shapes, letters and pictures on a layer of its own, in one call of the graphics card. Each is one square; the
// card works out a shape's round corners, its slope of colour, the light along its edge and its shadow, so it is smooth
// at any size. Letters are written by the browser into one sheet, at the size the glass shows them. It knows no HUD:
// what is drawn where is said by paint.ts.
import {
  type Box2,
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  CustomBlending,
  DynamicDrawUsage,
  LinearFilter,
  Mesh,
  OneFactor,
  OneMinusSrcAlphaFactor,
  OrthographicCamera,
  Scene,
  ShaderMaterial,
  type Vector2,
  type WebGLRenderer,
} from 'three';
import { ICONS, type Icon } from './icons.ts';
import type { Font, WidthOf } from './where.ts';

/** Its middle, half of its width and height, and how round its corners are. */
export interface Shape {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
  readonly round: number;
  readonly isHex?: boolean;
}
/** From one colour above to another below. */
export interface Fill {
  readonly face: string;
  readonly low?: string;
  readonly alpha?: number;
  readonly edge?: number;
  readonly puff?: number;
}

export interface Brush {
  readonly widthOf: WidthOf;
  /** The sheet was full: what was drawn last misses something, so draw once more. */
  readonly isShort: boolean;
  /** `width` and `height` in the HUD's points, and how many dots of the glass one of them is. */
  begin(width: number, height: number, dots: number): void;
  end(): void;
  /** Moves, shrinks about a point and fades all that `draw` draws. */
  within(change: Change, draw: () => void): void;
  shape(shape: Shape, fill: Fill): void;
  shadow(shape: Shape, colour: string, alpha: number, soft: number, down: number): void;
  outline(shape: Shape, colour: string, thick: number): void;
  text(text: string, x: number, y: number, font: Font, colour: string, align?: 'left' | 'center' | 'right'): void;
  /** Turned by so many degrees. */
  icon(name: Icon, x: number, y: number, size: number, colour: string, turn?: number): void;
  picture(key: string, picture: CanvasImageSource, x: number, y: number, size: number): void;
  /** The letters are other ones now: a typeface came. */
  forget(): void;
  dispose(): void;
}
export interface Change {
  readonly x?: number;
  readonly y?: number;
  readonly size?: number;
  readonly about?: { readonly x: number; readonly y: number };
  readonly alpha?: number;
}

export const FAMILY = 'Nunito';
const SHEET = { width: 2048, height: 1024 } as const;
/** Dots around each picture in the sheet, so that no neighbour shows. */
const PAD = 3;
const MOST = 900;

/** What a square holds: letters in one colour, a picture in its own, a box, a tile of the map. */
const LETTERS = 0;
const PICTURE = 1;
const BOX = 2;
const HEX = 3;

const PARTS = [
  ['position', 3],
  ['at', 2],
  ['box', 4],
  ['top', 4],
  ['low', 4],
  ['look', 4],
] as const;

const VERTEX = `
attribute vec2 at;
attribute vec4 box, top, low, look;
varying vec2 vAt;
varying vec4 vBox, vTop, vLow, vLook;
void main() {
  vAt = at; vBox = box; vTop = top; vLow = low; vLook = look;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

// box: half its width, half its height, its corners, its kind. look: how soft it is, the light along its edge, how puffed
// it is, and how thick a line, for a line in place of a face.
const FRAGMENT = `
uniform sampler2D sheet;
uniform float dots;
varying vec2 vAt;
varying vec4 vBox, vTop, vLow, vLook;
float boxed(vec2 p, vec2 half_, float round_) {
  vec2 q = abs(p) - half_ + round_;
  return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - round_;
}
float hexed(vec2 p, float radius, float round_) {
  float a = radius * 0.8660254 - round_;
  p = abs(p.yx);
  p -= 2.0 * min(dot(vec2(-0.8660254, 0.5), p), 0.0) * vec2(-0.8660254, 0.5);
  p -= vec2(clamp(p.x, -0.5773503 * a, 0.5773503 * a), a);
  return length(p) * sign(p.y) - round_;
}
void main() {
  if (vBox.w < 1.5) {
    vec4 dot_ = texture2D(sheet, vAt);
    gl_FragColor = (vBox.w < 0.5 ? vec4(vTop.rgb * dot_.a, dot_.a) : dot_) * vTop.a;
    return;
  }
  float away = vBox.w < 2.5 ? boxed(vAt, vBox.xy, vBox.z) : hexed(vAt, vBox.y, vBox.z);
  vec4 colour = mix(vTop, vLow, clamp(vAt.y / vBox.y * 0.5 + 0.5, 0.0, 1.0));
  float covers;
  if (vLook.w > 0.0) covers = clamp(0.5 - (abs(away) - vLook.w * 0.5) * dots, 0.0, 1.0);
  else if (vLook.x > 0.0) {
    covers = 1.0 - smoothstep(-vLook.x, vLook.x, away);
    covers *= covers;
  } else {
    covers = clamp(0.5 - away * dots, 0.0, 1.0);
    float up = clamp(-vAt.y / vBox.y, -1.0, 1.0);
    float swell = exp(away / (vBox.y * 0.22)) * vLook.z * abs(up);
    colour.rgb = mix(colour.rgb, up > 0.0 ? vec3(1.0) : colour.rgb * colour.rgb * 0.72, swell);
    float rim = clamp(1.0 - abs(away + 0.9) / 1.1, 0.0, 1.0) * vLook.y * (0.18 + 0.7 * max(up, 0.0));
    colour.rgb = mix(colour.rgb, vec3(1.0), rim);
  }
  covers *= colour.a;
  gl_FragColor = vec4(colour.rgb * covers, covers);
}`;

const inks = new Map<string, readonly number[]>();
/** As it is written: this layer does not turn colours to light and back. */
function inkOf(colour: string): readonly number[] {
  const known = inks.get(colour);
  if (known) return known;
  const ink = [1, 3, 5].map((i) => Number.parseInt(colour.slice(i, i + 2), 16) / 255);
  inks.set(colour, ink);
  return ink;
}
/** Between two colours. */
export const mixed = (from: string, to: string, share: number): string =>
  `#${inkOf(from)
    .map((part, i) =>
      Math.round((part + ((inkOf(to)[i] ?? 0) - part) * share) * 255)
        .toString(16)
        .padStart(2, '0'),
    )
    .join('')}`;

/** Letters that change often are kept one by one, or every sum of gold would take a place in the sheet. */
export const IS_COUNT = /^[\d×/+−. \u00a0]+$/;

interface Spot {
  readonly x: number;
  readonly y: number;
}
interface Cell {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

export function createBrush(renderer: WebGLRenderer): Brush {
  const lists = PARTS.map(([, size]) => new Float32Array(MOST * 4 * size));
  const attributes = PARTS.map(([, size], i) =>
    new BufferAttribute(lists[i] as Float32Array, size).setUsage(DynamicDrawUsage),
  );
  const corners = new Uint16Array(MOST * 6);
  for (let i = 0; i < MOST; i++)
    corners.set(
      [0, 1, 2, 0, 2, 3].map((corner) => i * 4 + corner),
      i * 6,
    );
  const geometry = new BufferGeometry().setIndex(new BufferAttribute(corners, 1));
  PARTS.forEach(([name], i) => {
    geometry.setAttribute(name, attributes[i] as BufferAttribute);
  });

  const sheet = document.createElement('canvas');
  sheet.width = SHEET.width;
  sheet.height = SHEET.height;
  const pen = sheet.getContext('2d') as CanvasRenderingContext2D;
  const texture = new CanvasTexture(sheet);
  texture.generateMipmaps = false;
  texture.minFilter = texture.magFilter = LinearFilter;
  texture.premultiplyAlpha = true;
  // The first row of the canvas is the first of the picture, so that a part of it is the same part of both.
  texture.flipY = false;
  /** The same canvas for Three, which copies a part only from a picture that the graphics card does not have. */
  const source = new CanvasTexture(sheet);
  /** The part that was drawn on since the last picture; the whole goes over when it was wiped. */
  let fresh: { readonly min: Spot; readonly max: Spot } | undefined;
  let sent = 0;
  const sharp = { value: 1 };
  const material = new ShaderMaterial({
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
    uniforms: { sheet: { value: texture }, dots: sharp },
    transparent: true,
    depthTest: false,
    depthWrite: false,
    blending: CustomBlending,
    blendSrc: OneFactor,
    blendDst: OneMinusSrcAlphaFactor,
  });
  const mesh = new Mesh(geometry, material);
  mesh.frustumCulled = false;
  const scene = new Scene().add(mesh);
  const camera = new OrthographicCamera(0, 1, 0, -1, -1, 1);

  let count = 0;
  let dots = 1;
  let now = { x: 0, y: 0, size: 1, alpha: 1 };
  const cells = new Map<string, Cell>();
  const widths = new Map<string, number>();
  let shelf = { x: 0, y: 0, high: 0 };
  let isShort = false;

  function wipe(): void {
    cells.clear();
    shelf = { x: 0, y: 0, high: 0 };
    pen.clearRect(0, 0, SHEET.width, SHEET.height);
    isShort = false;
    fresh = undefined;
    texture.needsUpdate = true;
  }
  /** All of it is eight million numbers, and one new word is no reason to send them. */
  function send(): void {
    // Three asks of a part no more than its corners.
    if (fresh && sent === texture.version)
      renderer.copyTextureToTexture(source, texture, fresh as Box2, fresh.min as Vector2);
    sent = texture.version;
    fresh = undefined;
  }

  function square(box: Cell, at: readonly [number, number, number, number], rest: readonly (readonly number[])[]) {
    if (count >= MOST) return;
    const first = count++ * 4;
    const [x1, y1, x2, y2] = at;
    const places = [
      [box.x, box.y, x1, y1],
      [box.x, box.y + box.h, x1, y2],
      [box.x + box.w, box.y + box.h, x2, y2],
      [box.x + box.w, box.y, x2, y1],
    ] as const;
    places.forEach(([x, y, u, v], i) => {
      lists[0]?.set([x, -y, 0], (first + i) * 3);
      lists[1]?.set([u, v], (first + i) * 2);
      rest.forEach((part, k) => {
        lists[k + 2]?.set(part, (first + i) * 4);
      });
    });
  }

  function drawn(shape: Shape, fill: Fill, [soft, edge, puff, line]: readonly [number, number, number, number]) {
    const { size } = now;
    const alpha = (fill.alpha ?? 1) * now.alpha;
    if (alpha < 0.004) return;
    const [w, h, round] = [shape.w * size, shape.h * size, shape.round * size];
    const out = (soft + line) * size + 1.5;
    const [x, y] = [now.x + shape.x * size, now.y + shape.y * size];
    square(
      { x: x - w - out, y: y - h - out, w: 2 * (w + out), h: 2 * (h + out) },
      [-w - out, -h - out, w + out, h + out],
      [
        [w, h, round, shape.isHex ? HEX : BOX],
        [...inkOf(fill.face), alpha],
        [...inkOf(fill.low ?? fill.face), alpha],
        [soft * size, edge, puff, line],
      ],
    );
  }

  /** A place in the sheet, in dots; drawn when it is first asked for. */
  function cellOf(key: string, w: number, h: number, draw: () => void): Cell | undefined {
    const known = cells.get(key);
    if (known) return known;
    const [wide, high] = [Math.ceil(w) + 2 * PAD, Math.ceil(h) + 2 * PAD];
    if (shelf.x + wide > SHEET.width) shelf = { x: 0, y: shelf.y + shelf.high, high: 0 };
    if (shelf.y + high > SHEET.height) {
      isShort = true;
      return undefined;
    }
    const cell = { x: shelf.x, y: shelf.y, w: wide, h: high };
    shelf = { x: shelf.x + wide, y: shelf.y, high: Math.max(shelf.high, high) };
    pen.save();
    pen.translate(cell.x + PAD, cell.y + PAD);
    draw();
    pen.restore();
    cells.set(key, cell);
    const { min, max } = fresh ?? { min: cell, max: cell };
    fresh = {
      min: { x: Math.min(min.x, cell.x), y: Math.min(min.y, cell.y) },
      max: { x: Math.max(max.x, cell.x + wide), y: Math.max(max.y, cell.y + high) },
    };
    return cell;
  }

  /** Puts a cell with its first dot at a place of the HUD. */
  function stamp(cell: Cell | undefined, x: number, y: number, colour: string, kind = LETTERS): void {
    if (!cell || now.alpha < 0.004) return;
    // At rest on whole dots, or letters would blur.
    const whole = (value: number) => (now.size === 1 ? Math.round(value * dots) / dots : value);
    const scale = now.size / dots;
    const box = {
      x: whole(now.x + x * now.size) - PAD * scale,
      y: whole(now.y + y * now.size) - PAD * scale,
      w: cell.w * scale,
      h: cell.h * scale,
    };
    const none = [0, 0, 0, 0];
    square(
      box,
      [cell.x / SHEET.width, cell.y / SHEET.height, (cell.x + cell.w) / SHEET.width, (cell.y + cell.h) / SHEET.height],
      [[1, 1, 0, kind], [...inkOf(colour), now.alpha], none, none],
    );
  }

  const fontOf = ({ size, isBold }: Font) =>
    `${isBold ? 800 : 600} ${size * dots}px "${FAMILY}", system-ui, sans-serif`;
  /** Measured as large as it is drawn, for a browser rounds letters otherwise at another size. */
  const widthOf: WidthOf = (text, font) => {
    if (IS_COUNT.test(text) && text.length > 1)
      return [...text].reduce((sum, letter) => sum + widthOf(letter, font), 0);
    const style = fontOf(font);
    const key = `${style}|${text}`;
    const known = widths.get(key);
    if (known !== undefined) return known;
    pen.font = style;
    const width = pen.measureText(text).width / dots;
    widths.set(key, width);
    return width;
  };

  return {
    widthOf,
    get isShort() {
      return isShort;
    },
    begin(width, height, nextDots) {
      if (nextDots !== dots) {
        dots = nextDots;
        widths.clear();
        wipe();
      } else if (isShort) wipe();
      sharp.value = dots;
      camera.right = width;
      camera.bottom = -height;
      camera.updateProjectionMatrix();
      count = 0;
      now = { x: 0, y: 0, size: 1, alpha: 1 };
    },
    end() {
      for (const attribute of attributes) {
        attribute.clearUpdateRanges();
        attribute.addUpdateRange(0, count * 4 * attribute.itemSize);
        attribute.needsUpdate = true;
      }
      geometry.setDrawRange(0, count * 6);
      send();
      renderer.render(scene, camera);
    },
    within({ x = 0, y = 0, size = 1, about = { x: 0, y: 0 }, alpha = 1 }, draw) {
      const before = now;
      now = {
        x: before.x + (x + about.x * (1 - size)) * before.size,
        y: before.y + (y + about.y * (1 - size)) * before.size,
        size: before.size * size,
        alpha: before.alpha * alpha,
      };
      draw();
      now = before;
    },
    shape: (shape, fill) => drawn(shape, fill, [0, fill.edge ?? 0, fill.puff ?? 0, 0]),
    shadow: (shape, colour, alpha, soft, down) =>
      drawn({ ...shape, y: shape.y + down }, { face: colour, alpha }, [soft, 0, 0, 0]),
    outline: (shape, colour, thick) => drawn(shape, { face: colour }, [0, 0, 0, thick]),
    text(text, x, y, font, colour, align = 'left') {
      if (!text) return;
      const width = widthOf(text, font);
      let left = align === 'left' ? x : align === 'center' ? x - width / 2 : x - width;
      const style = fontOf(font);
      for (const piece of IS_COUNT.test(text) ? text : [text]) {
        const wide = widthOf(piece, font);
        const cell = cellOf(`${style}|${piece}`, wide * dots, font.size * 1.5 * dots, () => {
          pen.font = style;
          pen.fillStyle = '#fff';
          pen.fillText(piece, 0, font.size * 1.1 * dots);
        });
        // `y` is the middle of a line, by the height of its small letters and its capitals.
        stamp(cell, left, y - font.size * 0.745, colour);
        left += wide;
      }
    },
    icon(name, x, y, size, colour, turn = 0) {
      const side = Math.round(size * dots);
      const { path, isWhole } = ICONS[name] as { path: string; isWhole?: true };
      const cell = cellOf(`${name}|${side}|${turn}`, side, side, () => {
        pen.translate(side / 2, side / 2);
        pen.rotate((turn * Math.PI) / 180);
        pen.scale(side / 24, side / 24);
        pen.translate(-12, -12);
        const lines = new Path2D(path);
        pen.fillStyle = pen.strokeStyle = '#fff';
        pen.lineCap = pen.lineJoin = 'round';
        pen.lineWidth = isWhole ? 1.7 : 2.5;
        if (isWhole) pen.fill(lines, 'evenodd');
        pen.stroke(lines);
      });
      stamp(cell, x - size / 2, y - size / 2, colour);
    },
    picture(key, picture, x, y, size) {
      const side = Math.round(size * dots);
      const cell = cellOf(`${key}|${side}`, side, side, () => {
        pen.imageSmoothingQuality = 'high';
        pen.drawImage(picture, 0, 0, side, side);
      });
      stamp(cell, x - size / 2, y - size / 2, '#ffffff', PICTURE);
    },
    forget() {
      widths.clear();
      wipe();
    },
    dispose() {
      geometry.dispose();
      material.dispose();
      texture.dispose();
    },
  };
}

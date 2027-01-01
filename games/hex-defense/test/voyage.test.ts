// Out on the sea without a browser: what is made before one goes there and for whom, and that the page and the shadows
// are those of what is on the glass. Where the islands lie is in islands.test.ts.
import { type Camera, DirectionalLight, type Scene } from 'three';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { type Pieces, standIns } from '../client/scene/pieces.ts';
import { createVoyage, type VoyageOf } from '../client/voyage.ts';
import { LEVELS } from '../content/levels.ts';
import { element, withoutBrowser } from './elements.ts';

beforeEach(withoutBrowser);
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});
const [FIRST, SECOND] = LEVELS as unknown as readonly [(typeof LEVELS)[number], (typeof LEVELS)[number]];
const GLASS = { width: 390, height: 780, insets: { top: 0, right: 0, bottom: 0, left: 0 }, measure: 1 };
const SHORES = LEVELS.map((land) => ({ land, isOpen: true }));

function embark() {
  const page = { pieces: standIns() as Pieces, isFine: true, met: [] as unknown[], time: 0 };
  /** The suns of the islands in the last picture, and whether that draws their shadows again. */
  let suns: { readonly casts: boolean; readonly isAnew: boolean }[] = [];
  let drawn = 0;
  const renderer = {
    ...{ domElement: element(), autoClear: true, clearDepth: () => {}, compile: () => {}, info: { programs: [] } },
    render(scene: Scene, _: Camera) {
      drawn += 1;
      if (scene.background) suns = [];
      for (const one of scene.children)
        if (one instanceof DirectionalLight) {
          suns.push({ casts: one.castShadow, isAnew: one.shadow.needsUpdate });
          // As Three.js does once it has drawn them.
          one.shadow.needsUpdate = false;
        }
    },
  };
  const [over, picked, captured] = [element(), [] as number[], [] as number[]];
  const voyage = createVoyage({
    ...{
      renderer,
      calm: true,
      isAwake: () => true,
      isDouble: () => false,
      over,
      pick: (at: number) => picked.push(at),
    },
    ...{ pieces: () => page.pieces, isFine: () => page.isFine },
    meet: (land: unknown) => void page.met.push(land),
  } as unknown as VoyageOf);
  /** What the title does with each picture, until there is nothing left to make. */
  const makeAll = () => {
    for (let i = 0; i < 60; i++) voyage.makeReady(LEVELS, 0);
  };
  Object.assign(voyage.element, {
    setPointerCapture: (id: number) => void captured.push(id),
    getBoundingClientRect: () => ({ left: 0, top: 0 }),
  });
  /** A finger on the sea, or on what lies over it with this id. What it does comes to what holds both. */
  const touch = (type: string, x: number, y: number, id?: string) => {
    const event = new Event(`pointer${type}`);
    const more = { pointerId: 7, button: 0, clientX: x, clientY: y, timeStamp: page.time };
    for (const [name, value] of Object.entries({ ...more, target: id ? { id } : voyage.element }))
      Object.defineProperty(event, name, { value });
    page.time += 16;
    over.dispatchEvent(event);
  };
  return { voyage, page, renderer, makeAll, suns: () => suns, drawn: () => drawn, touch, picked, captured };
}

describe('the sea between the islands', () => {
  it('has the ground of the land one looks at ready, for that land and these shapes alone, and once', () => {
    const { voyage, page, makeAll } = embark();
    voyage.lookAt(SECOND);
    expect(voyage.groundOf(FIRST), 'another land').toBe(undefined);
    voyage.lookAt(SECOND);
    makeAll();
    const ground = voyage.groundOf(SECOND);
    expect(ground?.squares.length).toBeGreaterThan(0);
    expect(voyage.groundOf(SECOND), 'a scene gives its shapes back, so no other may have them').toBe(undefined);

    // What is only begun is done at once.
    voyage.lookAt(SECOND);
    expect(voyage.groundOf(SECOND)?.squares).toHaveLength(ground?.squares.length ?? 0);

    voyage.lookAt(SECOND);
    makeAll();
    page.pieces = standIns();
    expect(voyage.groundOf(SECOND), 'better shapes came').toBe(undefined);
    voyage.lookAt(SECOND);
    voyage.lookAt(FIRST);
    expect(voyage.groundOf(SECOND), 'one looks elsewhere').toBe(undefined);
  });

  it('thinks of who will be on that land only when all else is made', () => {
    const { voyage, page, makeAll } = embark();
    voyage.lookAt(SECOND);
    voyage.makeReady(LEVELS, 0);
    expect(page.met).toEqual([]);
    makeAll();
    expect(new Set(page.met)).toEqual(new Set([SECOND]));
  });

  it('has the page around it in its own colour while it is open, whatever the land does meanwhile', () => {
    const { voyage } = embark();
    const { style } = document.documentElement;
    const own = () => style.getPropertyValue('--sea-sky');
    expect(own()).toBe('');
    voyage.open(SHORES, 0, GLASS);
    expect(own()).toMatch(/^#[0-9a-f]{6}$/);
    voyage.close();
    expect(own()).toBe('');
  });

  it('throws shadows if the picture is to have them, also when that was chosen while it was ready to open', () => {
    const { voyage, page, makeAll, suns, drawn } = embark();
    makeAll();
    const before = drawn();
    makeAll();
    expect(drawn(), 'all of it was drawn once, off the glass').toBe(before);
    for (const isFine of [false, true]) {
      page.isFine = isFine;
      makeAll();
      const ready = drawn();
      expect(ready, 'it has other shaders now').toBeGreaterThan(before);
      voyage.open(SHORES, 0, GLASS);
      voyage.show();
      expect(suns().length).toBeGreaterThan(1);
      for (const { casts } of suns()) expect(casts).toBe(isFine);
      voyage.show();
      for (const { isAnew } of suns()) expect(isAnew, 'they are kept').toBe(false);
      // It was closed without a game between: what is made stays as it is.
      voyage.close();
      makeAll();
    }
  });

  it('draws its shadows again when the graphics card has forgotten them, on the title or out on the sea', () => {
    const { voyage, renderer, makeAll, suns, drawn } = embark();
    const forget = () => renderer.domElement.dispatchEvent(new Event('webglcontextrestored'));
    makeAll();
    const before = drawn();
    forget();
    makeAll();
    expect(drawn(), 'and its shaders').toBeGreaterThan(before);
    voyage.open(SHORES, 0, GLASS);
    voyage.show();
    expect(voyage.busy).toBe(false);
    forget();
    expect(voyage.busy, 'nothing else asks for a picture').toBe(true);
    voyage.show();
    expect(suns().length).toBeGreaterThan(1);
    for (const { isAnew } of suns()) expect(isAnew).toBe(true);
    voyage.show();
    for (const { isAnew } of suns()) expect(isAnew).toBe(false);
  });

  it('goes with a finger that went down on the name of an island, once it drags', () => {
    const { voyage, touch, picked, captured } = embark();
    voyage.open(SHORES, 2, GLASS);
    voyage.show();
    const places = () => JSON.stringify(voyage.places());
    const before = places();
    touch('down', 200, 300, 'isle-2');
    touch('move', 204, 303, 'isle-2');
    touch('up', 204, 303, 'isle-2');
    expect([picked, captured, places()], 'a tap is for the name itself').toEqual([[], [], before]);

    touch('down', 200, 300, 'isle-2');
    for (let y = 320; y < 620; y += 20) touch('move', 200, y, 'isle-2');
    expect(captured, 'it is the sea that has it now').toEqual([7]);
    voyage.show();
    expect(places()).not.toBe(before);
    touch('up', 200, 620);
    expect(picked).toHaveLength(1);
    expect(picked[0], 'where the sea came to rest, and not at the name').toBeGreaterThan(2);

    for (const id of ['after', 'harbour', 'sail']) {
      touch('down', 200, 300, id);
      touch('move', 200, 500, id);
      touch('up', 200, 500, id);
    }
    expect([picked.length, captured.length], 'what else lies over the sea keeps its finger').toEqual([1, 1]);
  });

  it('is at the island that was tapped', () => {
    const { voyage, touch, picked, captured } = embark();
    voyage.open(SHORES, 1, GLASS);
    voyage.show();
    const { x, y } = voyage.middle() as { x: number; y: number };
    touch('down', x, y);
    touch('up', x, y);
    expect([picked, captured]).toEqual([[1], [7]]);
  });
});

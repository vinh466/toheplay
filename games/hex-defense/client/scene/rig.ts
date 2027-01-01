// The player's view of the land, and what moves it: fingers, the wheel, keys, buttons, and a flight to a place. The ground
// under a finger stays under it, and the land never leaves the screen. It knows no picture and no page, so it is tested
// without either; whoever draws reads `view`.
import { MathUtils, Plane, Raycaster, Vector2, Vector3 } from 'three';
import {
  type Bounds,
  createCamera,
  halfSeen,
  lookAt,
  NO_ROOM,
  pictured,
  type Room,
  seenAt,
  TILT,
  type View,
  wholeView,
} from './camera.ts';
import { SQRT3 } from './place.ts';

// These are for a screen whose points are as large as most phones'; `unit` makes them larger or smaller (hud/where.ts).
/** A cell is never wider than this, unless the whole map already shows it so. */
const NEAREST = 130;
/** How wide a cell is where one has flown to: wide enough for a finger. */
const NEAR = 54;
/** With cells narrower than this a finger cannot choose one. */
export const FAR = 30;
/** A map that shows its cells at least so wide is played as a whole. */
const WHOLE_IS_NEAR = 40;
/** A finger that went farther than this is no tap. */
const SLOP = 8;
/** How fast keys move the view, in the screen's points a second. */
const DRIVE = 700;
/** Slower than this, in the screen's points a second, a glide looks as if it were over: then it is. */
const STILL = 25;
/** How long the whole land is shown before the first flight. */
const FIRST_LOOK_MS = 900;

export interface RigOptions {
  /** Where the player is at home. */
  readonly home: { readonly x: number; readonly z: number };
  /** Without motion: whatever would fly or glide is there at once. */
  readonly calm: boolean;
  /** How high the ground is that one sees at a point of the screen. */
  heightAt(x: number, y: number): number;
}

/** Points of the screen are counted from the picture's upper left corner. Times are in milliseconds. */
export interface Rig {
  /** Another one for each change. */
  readonly view: View;
  /** The whole picture, and what of it the HUD takes. */
  readonly width: number;
  readonly height: number;
  readonly room: Room;
  /** How large a point of the HUD is, in the screen's. */
  readonly unit: number;
  /** The middle of the picture on the ground, and half of what is in it: across, and up and down. */
  readonly seen: { readonly x: number; readonly z: number; readonly across: number; readonly down: number };
  /** The whole land is on the screen. */
  readonly isWhole: boolean;
  /** Cells are too small to choose one. */
  readonly isFar: boolean;
  /** One cannot go nearer. */
  readonly isNearest: boolean;
  /** Home is a place of its own, not the whole land. */
  readonly hasHome: boolean;
  /** The view goes on by itself. */
  readonly moving: boolean;
  /** Where it flies to, or where it is. */
  readonly goal: View;
  /** The last touch was a tap: it went nowhere, and stopped nothing. */
  readonly tapped: boolean;
  resize(width: number, height: number, room?: Room, unit?: number): void;
  down(id: number, x: number, y: number, now: number): void;
  move(id: number, x: number, y: number, now: number): void;
  up(id: number, now: number): void;
  /** The browser took the finger away. */
  cancel(id: number): void;
  /** Nearer by a factor, about a point of the screen; without one, about its middle and with a little flight. */
  zoom(by: number, x?: number, y?: number): void;
  /** Moves on as long as a key is held: −1, 0 or 1 to the right and down. */
  drive(right: number, down: number): void;
  /** Flies to what is under a point of the screen, near enough to choose a cell there. */
  approach(x: number, y: number): void;
  /** Goes to a view at once. */
  set(to: Partial<View>): void;
  fly(to: Partial<View>): void;
  /** The first view of a game: from home, and in a new one the whole land for a moment before. */
  open(isNew: boolean): void;
  goHome(): void;
  showWhole(): void;
  /**
   * The whole land for the title, whose words stand on the other side than what one has in a game; upright, `words` is
   * what they take over the land and under it.
   */
  showTitle(isAtOnce: boolean, words?: Pick<Room, 'top' | 'bottom'>): void;
  /** Flies just so far that a place is well on the screen, and near enough. */
  reveal(x: number, z: number, height: number): void;
  /**
   * Makes room around a place: `ask` is told where any place of the land would be, and answers how far on the screen all
   * of it should move. The view glides there, beyond the land's edge if need be. Without `ask` it comes back from there.
   */
  arrange(ask?: (where: (place: Vector3) => Point) => Point): void;
  /** Lets go of every finger and key: the game stands still. */
  letGo(): void;
  /** Lets time pass. */
  step(elapsed: number): void;
}

interface Point {
  readonly x: number;
  readonly y: number;
}
interface Flight {
  /** It only makes room: a touch meanwhile is a touch, and does not stop anything. */
  readonly isQuiet?: boolean;
  readonly from: View;
  readonly to: View;
  readonly long: number;
  /** Below 0 it has not begun. */
  gone: number;
}

const NOT_BEYOND = { x: 0, z: 0, cell: 0 } as const satisfies View;

export function createRig(bounds: Bounds, { home, calm, heightAt }: RigOptions): Rig {
  const camera = createCamera();
  const ray = new Raycaster();
  let [width, height] = [1, 1];
  let room = NO_ROOM;
  let unit = 1;
  /** What the HUD leaves free. A view is in the middle of it, and all is counted from it. */
  let free = { width: 1, height: 1 };
  let whole = wholeView(bounds, 1, 1);
  let view = whole;
  let flight: Flight | undefined;
  /** In units of the ground a second. */
  let speed = { x: 0, z: 0 };
  let driven = { x: 0, z: 0 };
  let tapped = true;
  /**
   * How far beyond what is allowed the view may go: on the ground, for what stands around a chosen cell, and how much
   * smaller a cell may be than when the whole land is seen, for the title.
   */
  let beyond: View = NOT_BEYOND;
  const scout = createCamera();

  const fingers = new Map<number, { x: number; y: number }>();
  let began = { x: 0, y: 0 };
  let moved = false;
  /** The point of the ground that is held, and how far the fingers were apart then. */
  let grab: { at: Vector3; spread: number; cell: number } | undefined;
  let last = { x: 0, z: 0, at: 0 };

  const homeView = (): View =>
    whole.cell >= WHOLE_IS_NEAR * unit ? whole : within({ ...home, cell: Math.max(NEAR * unit, whole.cell) });
  const isGliding = () => Math.hypot(speed.x, speed.z) * (view.cell / SQRT3) > STILL * unit;

  /** The same view, or the nearest to it that is allowed. */
  function within({ x, z, cell: wish }: View): View {
    const cell = MathUtils.clamp(wish, whole.cell - beyond.cell, Math.max(NEAREST * unit, whole.cell));
    // All of it is in the middle. The nearer, the farther beyond the land's edge one may look: at last, till the edge is
    // half way from the middle of the screen to its side.
    const near = 1 - whole.cell / cell;
    const seen = halfSeen(cell, free.width, free.height);
    const past = (land: number, half: number) =>
      near < 1e-3 ? 0 : MathUtils.clamp(land - half * (1 - near / 2), 0, land);
    const across = past((bounds.right - bounds.left) / 2, seen.across) + beyond.x;
    const down = past((bounds.bottom - bounds.top) / 2, seen.down) + beyond.z;
    return {
      x: MathUtils.clamp(x, whole.x - across, whole.x + across),
      z: MathUtils.clamp(z, whole.z - down, whole.z + down),
      cell,
    };
  }

  /** How far a view is beyond what is allowed without `beyond`. */
  function excess(of: View): View {
    const kept = beyond;
    beyond = NOT_BEYOND;
    const held = within(of);
    beyond = kept;
    return { x: Math.abs(of.x - held.x), z: Math.abs(of.z - held.z), cell: Math.max(0, held.cell - of.cell) };
  }

  /** As far as where it goes and where it is ask for; there, only as far as it still is (`step`). */
  function goBeyond(to: View, go: () => void): void {
    const [there, here] = [excess(to), excess(view)];
    beyond = {
      x: Math.max(there.x, here.x),
      z: Math.max(there.z, here.z),
      cell: Math.max(there.cell, here.cell),
    };
    go();
    if (!flight) beyond = there;
  }

  function place(next: View): void {
    const held = within(next);
    // At the edge a glide is over.
    if (held.x !== next.x) speed.x = 0;
    if (held.z !== next.z) speed.z = 0;
    if (held.x === view.x && held.z === view.z && held.cell === view.cell) return;
    view = held;
    lookAt(camera, view, free.height, bounds);
  }

  function under(x: number, y: number, level: number): Vector3 {
    ray.setFromCamera(
      new Vector2(((x - room.left) / free.width) * 2 - 1, 1 - ((y - room.top) / free.height) * 2),
      camera,
    );
    const hit = ray.ray.intersectPlane(new Plane(new Vector3(0, 1, 0), -level), new Vector3());
    // The view leans down at every point of the screen, so there is always ground.
    return hit ?? new Vector3(view.x, level, view.z);
  }

  /** Moves the view so that a point of the ground is under a point of the screen again. */
  function keep(at: Vector3, x: number, y: number): void {
    const now = under(x, y, at.y);
    place({ ...view, x: view.x + at.x - now.x, z: view.z + at.z - now.z });
  }

  function stop(): void {
    flight = undefined;
    speed = { x: 0, z: 0 };
  }

  /** The view goes elsewhere: a finger that still lies on the land no longer holds it, and is no tap when it leaves. */
  function dropFingers(): void {
    fingers.clear();
    grab = undefined;
    tapped = false;
  }

  const middle = () => {
    const all = [...fingers.values()];
    return {
      x: all.reduce((sum, { x }) => sum + x, 0) / all.length,
      y: all.reduce((sum, { y }) => sum + y, 0) / all.length,
    };
  };
  const spread = () => {
    const [a, b] = [...fingers.values()];
    return a && b ? Math.hypot(a.x - b.x, a.y - b.y) : 0;
  };
  function regrab(): void {
    if (fingers.size === 0) {
      grab = undefined;
      return;
    }
    const { x, y } = middle();
    grab = { at: under(x, y, heightAt(x, y)), spread: spread(), cell: view.cell };
  }

  function fly(to: Partial<View>, wait = 0, isQuiet = false): void {
    stop();
    if (!isQuiet) dropFingers();
    const goal = within({ ...view, ...to });
    const far = Math.hypot(goal.x - view.x, goal.z - view.z);
    // Less than a point of the screen is nothing to fly for, and a touch would only stop it.
    const isThere = (far * goal.cell) / SQRT3 < 1 && Math.abs(goal.cell / view.cell - 1) < 0.005;
    if (calm || isThere) {
      place(goal);
      // Whoever flies elsewhere has left the chosen cell's place beyond the edge.
      if (!isQuiet) beyond = excess(goal);
      return;
    }
    // Slowly enough to understand where one is taken.
    const long = MathUtils.clamp(240 + far * 9 + Math.abs(Math.log2(goal.cell / view.cell)) * 90, 260, 750);
    flight = { from: view, to: goal, long, gone: -wait, isQuiet };
  }

  return {
    get view() {
      return view;
    },
    get width() {
      return width;
    },
    get height() {
      return height;
    },
    get room() {
      return room;
    },
    get unit() {
      return unit;
    },
    get seen() {
      return pictured(view, width, height, room);
    },
    get isWhole() {
      return view.cell <= whole.cell * 1.01;
    },
    get isFar() {
      return view.cell < FAR * unit;
    },
    get isNearest() {
      return view.cell >= Math.max(NEAREST * unit, whole.cell) * 0.99;
    },
    get hasHome() {
      return whole.cell < WHOLE_IS_NEAR * unit;
    },
    get moving() {
      return flight !== undefined || driven.x !== 0 || driven.z !== 0 || (grab === undefined && isGliding());
    },
    get goal() {
      return flight?.to ?? view;
    },
    get tapped() {
      return tapped;
    },
    resize(newWidth, newHeight, newRoom = NO_ROOM, newUnit = 1) {
      const isAll = ({ cell }: View) => cell <= whole.cell * 1.01;
      const [wasWhole, toWhole] = [isAll(view), flight !== undefined && isAll(flight.to)];
      [width, height, room, unit] = [newWidth, newHeight, newRoom, newUnit];
      // On a glass that is too small for anything there is still a view.
      free = {
        width: Math.max(1, width - room.left - room.right),
        height: Math.max(1, height - room.top - room.bottom),
      };
      camera.aspect = free.width / free.height;
      whole = wholeView(bounds, free.width, free.height);
      view = wasWhole ? whole : within(view);
      // From here on, and not as far along as it was from there.
      if (flight) {
        const to = toWhole ? whole : within(flight.to);
        flight = { ...flight, from: view, to, gone: Math.min(0, flight.gone) };
      }
      lookAt(camera, view, free.height, bounds);
      if (grab) regrab();
    },
    down(id, x, y, now) {
      const stopped = (flight !== undefined && flight.gone >= 0 && !flight.isQuiet) || isGliding();
      stop();
      fingers.set(id, { x, y });
      if (fingers.size === 1) {
        began = { x, y };
        moved = false;
        tapped = !stopped;
      } else {
        moved = true;
        tapped = false;
      }
      last = { x: view.x, z: view.z, at: now };
      regrab();
    },
    move(id, x, y, now) {
      const finger = fingers.get(id);
      if (!finger) return;
      [finger.x, finger.y] = [x, y];
      if (!moved) {
        if (Math.hypot(x - began.x, y - began.y) < SLOP * unit) return;
        moved = true;
        tapped = false;
        regrab();
      }
      if (!grab) return;
      if (grab.spread > 0 && fingers.size > 1) place({ ...view, cell: (grab.cell * spread()) / grab.spread });
      const { x: atX, y: atY } = middle();
      keep(grab.at, atX, atY);
      const elapsed = (now - last.at) / 1000;
      if (elapsed < 0.012) return;
      // What the finger does now counts more than what it did before.
      const share = Math.min(1, elapsed * 14);
      speed = {
        x: MathUtils.lerp(speed.x, (view.x - last.x) / elapsed, share),
        z: MathUtils.lerp(speed.z, (view.z - last.z) / elapsed, share),
      };
      last = { x: view.x, z: view.z, at: now };
    },
    up(id, now) {
      if (!fingers.delete(id)) return;
      // A finger that rested before it left throws nothing; nor does one of two.
      if (calm || fingers.size > 0 || !moved || now - last.at > 70) speed = { x: 0, z: 0 };
      regrab();
    },
    cancel(id) {
      if (!fingers.delete(id)) return;
      tapped = false;
      speed = { x: 0, z: 0 };
      regrab();
    },
    zoom(by, x, y) {
      if (x === undefined || y === undefined) {
        fly({ ...(flight?.to ?? view), cell: (flight?.to ?? view).cell * by });
        return;
      }
      stop();
      const at = under(x, y, heightAt(x, y));
      place({ ...view, cell: view.cell * by });
      keep(at, x, y);
    },
    drive(right, down) {
      const next = { x: right, z: down };
      if (next.x === 0 && next.z === 0) {
        // It rolls out, as after a finger.
        if (!calm && (driven.x !== 0 || driven.z !== 0)) {
          const by = (DRIVE * unit * SQRT3) / view.cell;
          speed = { x: driven.x * by, z: (driven.z * by) / Math.sin(TILT) };
        }
      } else stop();
      driven = next;
    },
    approach(x, y) {
      const { x: atX, z } = under(x, y, heightAt(x, y));
      fly({ x: atX, z, cell: NEAR * unit });
    },
    set(to) {
      stop();
      dropFingers();
      place({ ...view, ...to });
    },
    fly,
    open(isNew) {
      stop();
      dropFingers();
      beyond = NOT_BEYOND;
      const goal = homeView();
      if (isNew && !calm && goal !== whole) {
        place(whole);
        fly(goal, FIRST_LOOK_MS);
      } else place(goal);
    },
    goHome: () => fly(homeView()),
    showWhole: () => fly(whole),
    showTitle(isAtOnce, words) {
      let to = whole;
      if (words) {
        // Between what is over the land and what is under it, and no nearer than in a game.
        const own = wholeView(bounds, free.width, Math.max(1, height - words.top - words.bottom));
        const cell = Math.min(own.cell, whole.cell);
        const lower = (words.top - words.bottom - (room.top - room.bottom)) / 2;
        to = { ...own, cell, z: own.z - (lower * SQRT3) / cell / Math.sin(TILT) };
      }
      const aside = ((room.right - room.left) * SQRT3) / to.cell;
      to = { ...to, x: to.x - aside };
      goBeyond(to, () => (isAtOnce ? this.set(to) : fly(to)));
    },
    reveal(x, z, above) {
      const to = flight?.to ?? view;
      if (to.cell < FAR * unit) {
        fly({ x, z, cell: NEAR * unit });
        return;
      }
      const dots = to.cell / SQRT3;
      const right = (x - to.x) * dots;
      const down = ((z - to.z) * Math.sin(TILT) - above * Math.cos(TILT)) * dots;
      const side = free.width / 2 - Math.min(free.width / 4, to.cell);
      const upper = free.height / 2 - Math.min(free.height / 4, to.cell * 1.5);
      const lower = free.height / 2 - Math.min(free.height / 4, to.cell);
      const over = (value: number, least: number, most: number) => value - MathUtils.clamp(value, least, most);
      const [byX, byZ] = [over(right, -side, side), over(down, -upper, lower)];
      if (byX !== 0 || byZ !== 0) fly({ ...to, x: to.x + byX / dots, z: to.z + byZ / dots / Math.sin(TILT) });
    },
    arrange(ask) {
      const start = flight?.to ?? view;
      beyond = NOT_BEYOND;
      let to = within(start);
      // The lean of the view makes a move on the screen not quite the same everywhere, so it is asked again from there.
      for (let i = 0; ask && i < 5; i++) {
        scout.aspect = free.width / free.height;
        lookAt(scout, to, free.height, bounds);
        const { x, y } = ask((place) => seenAt(scout, place, width, height, room));
        if (Math.hypot(x, y) < 0.5) break;
        const ground = SQRT3 / to.cell;
        to = { ...to, x: to.x - x * ground, z: to.z - (y * ground) / Math.sin(TILT) };
      }
      goBeyond(to, () => fly(to, 0, true));
    },
    letGo() {
      dropFingers();
      driven = { x: 0, z: 0 };
      speed = { x: 0, z: 0 };
    },
    step(elapsed) {
      if (flight) {
        flight.gone += elapsed;
        if (flight.gone <= 0) return;
        const share = Math.min(1, flight.gone / flight.long);
        const eased = share < 0.5 ? 4 * share ** 3 : 1 - (2 - 2 * share) ** 3 / 2;
        const { from, to } = flight;
        place({
          x: MathUtils.lerp(from.x, to.x, eased),
          z: MathUtils.lerp(from.z, to.z, eased),
          cell: from.cell * (to.cell / from.cell) ** eased,
        });
        if (share < 1) return;
        flight = undefined;
        beyond = excess(view);
        return;
      }
      if (grab) return;
      const seconds = elapsed / 1000;
      if (driven.x !== 0 || driven.z !== 0) {
        const by = (DRIVE * unit * SQRT3 * seconds) / view.cell;
        place({ ...view, x: view.x + driven.x * by, z: view.z + (driven.z * by) / Math.sin(TILT) });
      } else if (isGliding()) {
        place({ ...view, x: view.x + speed.x * seconds, z: view.z + speed.z * seconds });
        const left = Math.exp(-4.2 * seconds);
        speed = { x: speed.x * left, z: speed.z * left };
      }
    },
  };
}

// What moves in the HUD, and whether something still does: a thing comes and goes softly, and gives way under a finger.

export interface Motion {
  readonly calm: boolean;
  /** Something has not come to rest: another picture is needed. */
  readonly moving: boolean;
  begin(now: number): void;
  /** Goes from where it is to a goal, in about so many milliseconds; `from` is where it begins. */
  ease(id: string, goal: number, long: number, from?: number): number;
  /** 0 is free, 1 is pressed: down at once, and back with a small swing. */
  spring(id: string, goal: number): number;
  forget(id: string): void;
}

/** After a rest the first step is no longer than this, or all would be over before it was seen. */
const LONGEST_MS = 34;
const NEARLY = 0.003;
/** How stiff the spring is, and what brakes it. */
const DOWN = { pull: 1500, brake: 62 } as const;
const BACK = { pull: 620, brake: 36 } as const;

/** `calm`: whatever would move is there at once. */
export function createMotion(calm: boolean): Motion {
  const eased = new Map<string, number>();
  const springs = new Map<string, { at: number; speed: number }>();
  let last = 0;
  let elapsed = 0;
  let moving = false;
  return {
    calm,
    get moving() {
      return moving;
    },
    begin(now) {
      elapsed = Math.max(0, Math.min(LONGEST_MS, now - last));
      last = now;
      moving = false;
    },
    ease(id, goal, long, from = goal) {
      const was = eased.get(id) ?? from;
      let next = calm ? goal : was + (goal - was) * (1 - Math.exp((-3 * elapsed) / long));
      if (Math.abs(goal - next) < NEARLY) next = goal;
      else moving = true;
      eased.set(id, next);
      return next;
    },
    spring(id, goal) {
      const one = springs.get(id) ?? { at: 0, speed: 0 };
      springs.set(id, one);
      const { pull, brake } = goal > 0 ? DOWN : BACK;
      for (let left = elapsed / 1000; left > 0; left -= 0.004) {
        const part = Math.min(0.004, left);
        one.speed += ((goal - one.at) * pull - one.speed * brake) * part;
        one.at += one.speed * part;
      }
      if (calm || (Math.abs(goal - one.at) < NEARLY && Math.abs(one.speed) < 0.05)) {
        one.at = goal;
        one.speed = 0;
      } else moving = true;
      return one.at;
    },
    forget(id) {
      eased.delete(id);
      springs.delete(id);
    },
  };
}

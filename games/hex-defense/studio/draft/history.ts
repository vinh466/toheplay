// Undoing. The document is one value, so a step is an older value and nothing else. What belongs together, a stroke of
// the brush, the drag of a point, typing in one field, is one step: a run.

export interface History<T> {
  readonly now: T;
  readonly past: readonly T[];
  readonly future: readonly T[];
  /** The run that is under way; an edit with the same name goes on with it. */
  readonly run: string | undefined;
}

/** So a long day of drawing does not fill the memory. */
const MOST = 500;

export const historyOf = <T>(now: T): History<T> => ({ now, past: [], future: [], run: undefined });

export function edit<T>(history: History<T>, next: T, run?: string): History<T> {
  if (next === history.now) return history;
  if (run !== undefined && run === history.run) return { ...history, now: next, future: [] };
  return { now: next, past: [...history.past, history.now].slice(-MOST), future: [], run };
}

/** The run is over: what comes next is a step of its own. */
export const settle = <T>(history: History<T>): History<T> =>
  history.run === undefined ? history : { ...history, run: undefined };

/** The same change in every step, the undone ones too. One that is then as its neighbour is no step any more. */
export function everywhere<T>(
  { now, past, future }: History<T>,
  make: (value: T) => T,
  isSame: (one: T, other: T) => boolean,
): History<T> {
  const here = make(now);
  /** Going away from now. */
  const steps = (values: readonly T[]) => {
    const kept: T[] = [];
    for (const value of values.map(make)) if (!isSame(value, kept.at(-1) ?? here)) kept.push(value);
    return kept;
  };
  return { now: here, past: steps(past.toReversed()).reverse(), future: steps(future), run: undefined };
}

export function undo<T>({ now, past, future, run }: History<T>): History<T> {
  const before = past.at(-1);
  if (before === undefined) return { now, past, future, run };
  return { now: before, past: past.slice(0, -1), future: [now, ...future], run: undefined };
}

export function redo<T>({ now, past, future, run }: History<T>): History<T> {
  const [next, ...rest] = future;
  if (next === undefined) return { now, past, future, run };
  return { now: next, past: [...past, now], future: rest, run: undefined };
}

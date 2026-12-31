// Work in parts: making a land takes a phone longer than one picture may. Who has the time does it at once; who does not
// takes a step now and then, and pictures go on in between.
export type Steps<T = void> = Generator<undefined, T, undefined>;

/** Does all that is left. */
export function atOnce<T>(steps: Steps<T>): T {
  for (;;) {
    const { done, value } = steps.next();
    if (done) return value as T;
  }
}

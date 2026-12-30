// While one draws, a new wish comes before the last one is fulfilled. One job runs at a time and only the newest waits:
// what was wished between them nobody would see any more.

export interface Latest<Wish> {
  ask(wish: Wish): void;
  /** Something runs or waits. */
  readonly isBusy: boolean;
}

/** `done` is told each result with its wish; `failed` each error. The queue goes on after both. */
export function latest<Wish, Result>(
  work: (wish: Wish) => Promise<Result>,
  done: (result: Result, wish: Wish) => void,
  failed: (error: unknown) => void,
): Latest<Wish> {
  let waiting: { readonly wish: Wish } | undefined;
  let isBusy = false;

  async function run(first: Wish): Promise<void> {
    isBusy = true;
    for (let next: { readonly wish: Wish } | undefined = { wish: first }; next; next = waiting) {
      waiting = undefined;
      const { wish } = next;
      try {
        done(await work(wish), wish);
      } catch (error) {
        failed(error);
      }
    }
    isBusy = false;
  }
  return {
    ask(wish) {
      if (isBusy) waiting = { wish };
      else void run(wish);
    },
    get isBusy() {
      return isBusy;
    },
  };
}

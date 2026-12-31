// One thing that is built when somebody asks for it and it is out of date (packet dev-form, V3): the hub, a game, the
// shared packages, the API. Whoever asks gets it as the files are now, never an older one; what is asked for twice at
// once is built once; and while it is broken the last good one goes on.

/** What stands now. */
export interface Standing {
  readonly id: string;
  /** Another one for each good build, also after a new start of the form; empty before the first. */
  readonly build: string;
  /** Why the newest does not stand; `undefined` when it does. */
  readonly error: string | undefined;
  /** The last words of the one before, when that ended by itself: a process can, a build cannot. */
  readonly died?: string;
}

export interface PartOptions<T> {
  readonly id: string;
  /** Another text whenever a build would come out otherwise. */
  readonly stamp: () => string;
  /** Throws an error whose message is fit to be read. */
  readonly make: () => Promise<T>;
  /** Told of each build, with the milliseconds it took. */
  readonly tell?: (standing: Standing, ms: number) => void;
}

/** Tells the builds of one run from those of another. */
const RUN = Date.now().toString(36);

export class Part<T> {
  readonly id: string;
  /** The last good builds, the newest first. A page that was opened before a change still asks for its own files. */
  readonly made: T[] = [];
  private readonly options: PartOptions<T>;
  private seen: string | undefined;
  private count = 0;
  private error: string | undefined;
  private busy: Promise<void> | undefined;

  constructor(options: PartOptions<T>) {
    this.id = options.id;
    this.options = options;
  }

  get standing(): Standing {
    return { id: this.id, build: this.count === 0 ? '' : `${RUN}.${this.count}`, error: this.error };
  }

  /** Resolves once what stands is what the files say, or cannot be built. Never throws. */
  async fresh(): Promise<Standing> {
    for (;;) {
      // A build under way may have begun before the last change, so what it leaves is looked at again.
      if (this.busy) await this.busy;
      else {
        const stamp = this.options.stamp();
        if (stamp === this.seen) return this.standing;
        this.busy = this.make(stamp).finally(() => {
          this.busy = undefined;
        });
      }
    }
  }

  /** What failed is tried again by the next who asks: the reason may lie outside the files. */
  retry(): void {
    if (this.error !== undefined) this.seen = undefined;
  }

  private async make(stamp: string): Promise<void> {
    const from = performance.now();
    this.seen = stamp;
    try {
      this.made.unshift(await this.options.make());
      this.made.splice(KEPT);
      this.count += 1;
      this.error = undefined;
    } catch (error) {
      this.error = error instanceof Error ? error.message : String(error);
    }
    this.options.tell?.(this.standing, performance.now() - from);
  }
}

/** Builds that stay. More would only fill the memory: a build of Hex Defense is 4 MB. */
const KEPT = 5;

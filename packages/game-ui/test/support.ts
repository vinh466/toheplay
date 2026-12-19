// Small fakes for the kit's tests: the repository has no DOM library, and the kit touches a narrow slice of one.

export class FakeClassList {
  readonly names = new Set<string>();
  add(name: string) {
    this.names.add(name);
  }
  remove(name: string) {
    this.names.delete(name);
  }
  toggle(name: string, force?: boolean) {
    const on = force ?? !this.names.has(name);
    if (on) this.names.add(name);
    else this.names.delete(name);
    return on;
  }
  contains(name: string) {
    return this.names.has(name);
  }
}

export class FakeElement {
  className = '';
  textContent: string | null = '';
  readonly children: FakeElement[] = [];
  readonly classList = new FakeClassList();
  readonly dataset: Record<string, string> = {};
  readonly offsetWidth = 0;
  readonly tagName: string;
  readonly ownerDocument: FakeDocument;
  constructor(tagName: string, ownerDocument: FakeDocument) {
    this.tagName = tagName;
    this.ownerDocument = ownerDocument;
  }
  append(...nodes: FakeElement[]) {
    this.children.push(...nodes);
  }
  prepend(...nodes: FakeElement[]) {
    this.children.unshift(...nodes);
  }
  /** Every element below, depth first. */
  all(): FakeElement[] {
    return this.children.flatMap((child) => [child, ...child.all()]);
  }
  find(className: string): FakeElement[] {
    return this.all().filter((element) => element.className.split(' ').includes(className));
  }
}

export class FakeDocument {
  createElement(tag: string) {
    return new FakeElement(tag, this);
  }
}

/** A frame clock the test moves by hand. */
export function manualFrames() {
  let time = 0;
  let next = 1;
  const waiting = new Map<number, (now: number) => void>();
  return {
    request(callback: (now: number) => void) {
      const handle = next++;
      waiting.set(handle, callback);
      return handle;
    },
    cancel(handle: number) {
      waiting.delete(handle);
    },
    now: () => time,
    /** Moves the clock and runs the frames waiting now. */
    advance(ms: number) {
      time += ms;
      const due = [...waiting.values()];
      waiting.clear();
      for (const callback of due) callback(time);
    },
    get pending() {
      return waiting.size;
    },
  };
}

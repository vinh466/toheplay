import { describe, expect, it } from 'vitest';
import { BackKeeper, type BackWindow } from '../src/host/back.ts';

/** A tab's history: the entries, where it stands, and `popstate`, told later as in a browser. */
class Tab implements BackWindow {
  readonly entries: { path: string; state: Record<string, unknown> | null }[];
  at: number;
  private readonly listeners = new Set<() => void>();
  readonly location: { readonly pathname: string };
  readonly history: BackWindow['history'];

  constructor(...paths: string[]) {
    this.entries = paths.map((path, idx) => ({ path, state: { idx } }));
    this.at = paths.length - 1;
    const tab = this;
    this.location = {
      get pathname() {
        return tab.here.path;
      },
    };
    this.history = {
      get state() {
        return tab.here.state;
      },
      pushState(state: Record<string, unknown>) {
        tab.entries.splice(tab.at + 1, Number.POSITIVE_INFINITY, { path: tab.here.path, state });
        tab.at += 1;
      },
      back: () => queueMicrotask(() => this.go(-1)),
    };
  }

  get here() {
    return this.entries[this.at] as (typeof this.entries)[number];
  }

  /** The player goes back or forward. Going past the first entry leaves the hub. */
  go(by: number): void {
    this.at += by;
    if (!this.here) throw new Error('the tab left the hub');
    for (const listener of [...this.listeners]) listener();
  }

  /** What the router does for `navigate('/', { replace: true })`. */
  toShelf(): void {
    this.entries[this.at] = { path: '/play/', state: { idx: this.at } };
  }

  addEventListener(_: 'popstate', listener: () => void): void {
    this.listeners.add(listener);
  }

  removeEventListener(_: 'popstate', listener: () => void): void {
    this.listeners.delete(listener);
  }

  get listening(): number {
    return this.listeners.size;
  }
}

function setup(...paths: string[]) {
  const tab = new Tab(...paths);
  let backs = 0;
  const keeper = new BackKeeper(tab, () => {
    backs += 1;
  });
  return { tab, keeper, backs: () => backs };
}

describe('"back" while a game holds the whole screen (ADR-0018)', () => {
  it('keeps one spare entry, with what the router keeps in it', () => {
    const { tab, keeper } = setup('/play/', '/play/hello');
    keeper.keep();
    keeper.keep();
    expect(tab.entries).toHaveLength(3);
    expect(tab.here).toMatchObject({ path: '/play/hello', state: { idx: 1 } });
  });

  it('hears every "back", also two in a row, and stays on the game', () => {
    const { tab, keeper, backs } = setup('/play/', '/play/hello');
    keeper.keep();
    for (const count of [1, 2, 3]) {
      tab.go(-1);
      expect(backs()).toBe(count);
      expect(tab.here.path).toBe('/play/hello');
      expect(tab.entries).toHaveLength(3);
    }
  });

  it.each([
    ['from the shelf', ['/play/', '/play/hello']],
    ["from the game's own address", ['/play/hello']],
  ])('leaves to the shelf, which has no game behind it: opened %s', async (_, paths) => {
    const { tab, keeper, backs } = setup(...paths);
    keeper.keep();
    keeper.leave(() => tab.toShelf());
    await Promise.resolve();
    expect(tab.here.path).toBe('/play/');
    expect(tab.entries.slice(0, tab.at + 1).map(({ path }) => path)).toEqual(paths.map(() => '/play/'));
    expect(backs()).toBe(0);
  });

  it('leaves at once when it never kept a spare entry', () => {
    const { tab, keeper } = setup('/play/', '/play/hello');
    keeper.leave(() => tab.toShelf());
    expect(tab.here.path).toBe('/play/');
  });

  it('hears "back" on a page that was reloaded on the spare entry', () => {
    const before = setup('/play/', '/play/hello');
    before.keeper.keep();
    before.keeper.stop();
    let backs = 0;
    new BackKeeper(before.tab, () => {
      backs += 1;
    });
    before.tab.go(-1);
    expect(backs).toBe(1);
  });

  it('says nothing when the player goes forward, or to another page of the hub', () => {
    const { tab, keeper, backs } = setup('/play/', '/play/hello');
    keeper.keep();
    tab.go(-2);
    tab.go(2);
    expect(backs()).toBe(0);
  });

  it('listens no more once stopped', () => {
    const { tab, keeper } = setup('/play/hello');
    keeper.stop();
    expect(tab.listening).toBe(0);
  });
});

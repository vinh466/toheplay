import { nextInt } from '@toheplay/rules';
import { describe, expect, it } from 'vitest';
import {
  blockValue,
  type Cell,
  COLS,
  cellAt,
  type Exponent,
  floorOf,
  hasMove,
  indexOf,
  isStuck,
  MAX_SHUFFLES,
  matches,
  merged,
  newGame,
  nextMilestone,
  type Play,
  ROWS,
  restore,
  type State,
  shuffle,
  spawn,
  tap,
  tapMerge,
} from '../rules/index.ts';

/** No two neighbours equal, even diagonally: 2×2 tiles of 8, 16, 32, 64 (exponents 3–6). */
const pattern = (col: number, row: number) => 3 + (col % 2) + 2 * (row % 2);

/** A stuck board (no equal neighbours), with some cells set to other exponents. */
function board(set: [col: number, row: number, exp: Exponent][] = [], extra: Partial<State> = {}): State {
  const grid = Array.from({ length: COLS * ROWS }, (_, i) => pattern(i % COLS, Math.floor(i / COLS)));
  for (const [col, row, exp] of set) grid[indexOf({ col, row })] = exp;
  return { ...newGame(1), grid, top: 6, ...extra };
}

const expAt = (state: State, col: number, row: number) => state.grid[indexOf({ col, row })];

function play(state: State, cell: Cell) {
  const result = tap(state, cell);
  if (!result.ok) throw new Error(result.reason);
  return result;
}

describe('a tap', () => {
  it('absorbs every equal neighbour, diagonals too, into their sum rounded up to a power of two', () => {
    const start = board([
      [2, 1, 1],
      [1, 0, 1], // diagonal, below left
      [2, 2, 1], // above
      [3, 2, 1], // diagonal, above right
    ]);
    const { state, events } = play(start, { col: 2, row: 1 });
    expect(events[0]).toEqual({
      type: 'merge',
      into: { col: 2, row: 1 },
      from: [
        { col: 1, row: 0 },
        { col: 2, row: 2 },
        { col: 3, row: 2 },
      ],
      steps: [1, 1, 1],
      exp: 3, // four 2s: 8
      gained: 8 * 3,
    });
    expect(expAt(state, 2, 1)).toBe(3);
    expect(state.score).toBe(24);
    expect(state.moves).toBe(1);
  });

  it('pulls in the whole group of equal blocks that touch one another, however far it reaches', () => {
    // A diagonal chain of 2s from the bottom-left corner, and one more 2 that touches none of them.
    const start = board([
      [0, 0, 1],
      [1, 1, 1],
      [2, 2, 1],
      [3, 3, 1],
      [4, 4, 1],
      [4, 0, 1],
    ]);
    const { state, events } = play(start, { col: 0, row: 0 });
    const merge = events[0];
    expect(merge?.type === 'merge' && [merge.from, merge.steps, merge.gained]).toEqual([
      [
        { col: 1, row: 1 },
        { col: 2, row: 2 },
        { col: 3, row: 3 },
        { col: 4, row: 4 },
      ],
      [1, 2, 3, 4],
      16 * 4,
    ]);
    expect(expAt(state, 0, 0)).toBe(4); // five 2s add up to 10: 16
    expect(expAt(state, 4, 0)).toBe(1); // not connected: left alone
  });

  it('makes the sum of the group, rounded up to a power of two', () => {
    // From 2s: a pair makes 4, three make 6 → 8, five make 10 → 16, ten make 20 → 32, …
    const sizes = [2, 3, 4, 5, 8, 9, 10, 16, 17];
    expect(sizes.map((size) => blockValue(merged(1, size)))).toEqual([4, 8, 8, 16, 16, 32, 32, 32, 64]);
    for (let exp = 1; exp <= 30; exp++) {
      for (let size = 2; size <= COLS * ROWS; size++) {
        const sum = blockValue(exp) * size;
        const made = blockValue(merged(exp, size));
        expect(made >= sum && made < 2 * sum, `${size} blocks of ${blockValue(exp)}`).toBe(true);
      }
    }
  });

  it('lets the blocks above fall into the holes and fills the board from the top', () => {
    const start = board([
      [2, 1, 1],
      [1, 0, 1],
      [2, 2, 1],
      [3, 2, 1],
    ]);
    const { state, events } = play(start, { col: 2, row: 1 });
    // Column 1 lost its bottom block: everything above moved one row down.
    expect(expAt(state, 1, 0)).toBe(pattern(1, 1));
    expect(expAt(state, 1, 5)).toBe(pattern(1, 6));
    expect(events.find((e) => e.type === 'fall')).toBeDefined();
    const fill = events.find((e) => e.type === 'fill');
    expect(fill?.type === 'fill' && fill.blocks.map((b) => [b.at.col, b.at.row, b.drop])).toEqual([
      [1, 6, 1],
      [2, 6, 1],
      [3, 6, 1],
    ]);
    expect(state.grid.every((exp) => exp >= 1)).toBe(true);
  });

  it('does nothing without an equal neighbour, outside the board or after the end', () => {
    const start = board([[0, 0, 1]]);
    expect(tap(start, { col: 0, row: 0 })).toEqual({ ok: false, reason: 'no_match' });
    expect(tap(start, { col: 5, row: 0 })).toEqual({ ok: false, reason: 'no_such_cell' });
    expect(tap({ ...start, over: true }, { col: 0, row: 0 })).toEqual({ ok: false, reason: 'game_over' });
  });

  it('earns a shuffle for a new largest block, up to three', () => {
    const start = board([
      [0, 0, 6],
      [1, 0, 6],
    ]);
    // With the pattern's 64 diagonally above, three 64s add up to 192: 256.
    const first = play({ ...start, shuffles: 1 }, { col: 0, row: 0 });
    expect(first.events).toContainEqual({ type: 'top', exp: 8, shuffles: 2, earned: true });
    expect(first.state.top).toBe(8);
    const full = play({ ...start, shuffles: MAX_SHUFFLES }, { col: 0, row: 0 });
    expect(full.events).toContainEqual({ type: 'top', exp: 8, shuffles: MAX_SHUFFLES, earned: false });
  });
});

describe('stuck and the end', () => {
  // One pair on a stuck board: after the tap, whether a move is left depends on the new blocks (the PRNG).
  const lastPair = board([
    [0, 0, 1],
    [1, 0, 1],
  ]);
  const stuckAfterTap = (shuffles: number) => {
    for (let rng = 0; rng < 2000; rng++) {
      const result = play({ ...lastPair, shuffles, rng }, { col: 0, row: 0 });
      if (!hasMove(result.state.grid)) return result;
    }
    throw new Error('no seed leaves the board stuck');
  };

  it('waits for a shuffle when no block has an equal neighbour', () => {
    const { state, events } = stuckAfterTap(1);
    expect(events.at(-1)).toEqual({ type: 'stuck', shuffles: 1 });
    expect(state.over).toBe(false);
    expect(isStuck(state)).toBe(true);
  });

  it('ends without a shuffle left and records a new best', () => {
    const { state, events } = stuckAfterTap(0);
    expect(state.over).toBe(true);
    expect(events.at(-1)).toEqual({ type: 'over', score: state.score, best: state.score, record: true });
  });

  it('a shuffle rearranges the same blocks so that a move exists, and costs one', () => {
    const stuck = board([], { shuffles: 2 });
    expect(hasMove(stuck.grid)).toBe(false);
    const result = shuffle(stuck);
    if (!result.ok) throw new Error(result.reason);
    expect(hasMove(result.state.grid)).toBe(true);
    expect([...result.state.grid].sort()).toEqual([...stuck.grid].sort());
    expect(result.state.shuffles).toBe(1);
    expect(result.events[0]?.type).toBe('shuffle');
  });

  it('keeps the shuffle for when it is needed', () => {
    expect(shuffle(newGame(5))).toEqual({ ok: false, reason: 'not_stuck' });
    expect(shuffle(board([], { shuffles: 0 }))).toEqual({ ok: false, reason: 'no_shuffles' });
  });
});

describe('the rising floor', () => {
  it('retires the 2s at the first 4K, then one more value at every second new largest block', () => {
    const tops = [6, 11, 12, 13, 14, 15, 16, 18, 20, 22];
    expect(tops.map(floorOf)).toEqual([1, 1, 2, 2, 3, 3, 4, 5, 6, 7]);
    expect(tops.map((top) => blockValue(nextMilestone(top)))).toEqual([
      4096, 4096, 16384, 16384, 65536, 65536, 262144, 1048576, 4194304, 16777216,
    ]);
  });

  it('clears the blocks under the floor when it rises, each scoring the new largest block', () => {
    // Two 2048s make the first 4K; two 2s on the board leave with it.
    const start = board(
      [
        [0, 0, 11],
        [1, 0, 11],
        [3, 3, 1],
        [0, 5, 1],
      ],
      { top: 11 },
    );
    const { state, events } = play(start, { col: 0, row: 0 });
    expect(events.map((e) => e.type)).toEqual(['merge', 'fall', 'fill', 'top', 'floor', 'fall', 'fill']);
    const floor = events.find((e) => e.type === 'floor');
    if (floor?.type !== 'floor') throw new Error('no floor event');
    expect(floor.floor).toBe(2);
    expect(floor.retired).toEqual([1]);
    expect(floor.cleared.map((b) => b.exp)).toEqual([1, 1]);
    expect(floor.gained).toBe(4096 * 2);
    expect(state.score).toBe(4096 + 4096 * 2);
    expect(state.grid.every((exp) => exp >= 2)).toBe(true);
  });

  it('announces the floor even when no block is under it', () => {
    const start = board(
      [
        [0, 0, 11],
        [1, 0, 11],
      ],
      { top: 11 },
    );
    const { events } = play(start, { col: 0, row: 0 });
    const floor = events.find((e) => e.type === 'floor');
    expect(floor).toEqual({ type: 'floor', floor: 2, retired: [1], cleared: [], gained: 0 });
    expect(events.at(-1)?.type).not.toBe('fill');
  });

  it('leaves the floor alone on an ordinary merge', () => {
    // Two 128s make a 256 with the floor at 4: nothing leaves.
    const start = board(
      [
        [0, 0, 7],
        [1, 0, 7],
      ],
      { top: 13 },
    );
    expect(play(start, { col: 0, row: 0 }).events.some((e) => e.type === 'floor')).toBe(false);
  });

  it('clears blocks left under the floor by an edited save at its next tap', () => {
    // A 32K was made (floor: 8), but 2s and a 4 are still on the board.
    const start = board(
      [
        [0, 0, 1],
        [1, 0, 1],
        [4, 6, 2],
        [3, 3, 1],
      ],
      { top: 15 },
    );
    const { state, events } = play(start, { col: 0, row: 0 });
    const floor = events.find((e) => e.type === 'floor');
    if (floor?.type !== 'floor') throw new Error('no floor event');
    // The floor stays at 8; the 4 just made, the lone 2 and the old 4 leave.
    expect(floor.floor).toBe(3);
    expect(floor.retired).toEqual([1, 2]);
    expect(floor.cleared.map((b) => b.exp).sort()).toEqual([1, 2, 2]);
    expect(floor.gained).toBe(32768 * 3);
    expect(state.grid.every((exp) => exp >= 3)).toBe(true);
  });
});

describe('new blocks', () => {
  it('come from the floor up', () => {
    const grid = new Array<Exponent>(COLS * ROWS).fill(9);
    grid[0] = 16;
    let rng = 11;
    const seen = new Set<number>();
    for (let i = 0; i < 2000; i++) {
      const [exp, next] = spawn(grid, rng, 4);
      seen.add(exp);
      rng = next;
    }
    expect([...seen].sort((a, b) => a - b)).toEqual([4, 5, 6, 7, 8, 9]);
  });

  it('start at 2, 4 and 8 and grow with the largest block, never above 64', () => {
    const seen = new Set<number>();
    let rng = 7;
    const small = new Array<Exponent>(COLS * ROWS).fill(3);
    for (let i = 0; i < 500; i++) {
      const [exp, next] = spawn(small, rng);
      seen.add(exp);
      rng = next;
    }
    expect([...seen].sort()).toEqual([1, 2, 3]);
    const big = [...small];
    big[0] = 15;
    for (let i = 0; i < 2000; i++) {
      const [exp, next] = spawn(big, rng);
      seen.add(exp);
      rng = next;
    }
    expect(Math.max(...seen)).toBe(6);
  });

  it('a new game is a full board with a move and one shuffle', () => {
    const game = newGame(123);
    expect(game.grid.every((exp) => exp >= 1 && exp <= 3)).toBe(true);
    expect(hasMove(game.grid)).toBe(true);
    expect(game.shuffles).toBe(1);
  });
});

describe('saves', () => {
  it('restores only valid games', () => {
    const game = newGame(3);
    expect(restore(JSON.parse(JSON.stringify(game)))).toEqual(game);
    expect(restore({ ...game, grid: [1, 2] })).toBeNull();
    expect(restore({ ...game, grid: game.grid.map(() => 0) })).toBeNull();
    expect(restore({ ...game, shuffles: 9 })).toBeNull();
    expect(restore({ ...game, version: 2 })).toBeNull();
    expect(restore({ ...game, mode: 'ranked' })).toBeNull();
    expect(restore({ ...game, rng: 2 ** 32 })).toBeNull();
    expect(restore({ ...game, top: 60 })).toBeNull();
    expect(restore(null)).toBeNull();
    // Stuck without a shuffle but not marked over (an old or edited save): it is over.
    expect(restore(board([], { shuffles: 0 }))?.over).toBe(true);
  });
});

/** Numbers for the players below, apart from the games' own. */
function dice(seed: number) {
  let state = seed;
  return (min: number, max: number) => {
    const draw = nextInt(state, min, max);
    state = draw.state;
    return draw.value;
  };
}

/** A game from its start, or a late one: any board between just under the floor and its largest block. */
function startState(seed: number): State {
  if (seed % 2 === 0) return newGame(seed);
  const roll = dice(seed);
  const top = roll(11, 24);
  const grid = Array.from({ length: COLS * ROWS }, () => roll(Math.max(1, floorOf(top) - 1), top));
  return { ...newGame(seed), grid, top: Math.max(top, ...grid), shuffles: 2 };
}

/** What a player does next: the first block that merges from a random cell on, or a shuffle when none does. */
function choose(state: State, from: number): Play {
  const length = state.grid.length;
  for (let i = 0; i < length; i++) {
    const cell = cellAt((from + i) % length);
    if (matches(state.grid, cell).length > 0) return { type: 'tap', cell };
  }
  return { type: 'shuffle' };
}

/** Plays one move and checks every invariant of the spec on it. Plain comparisons: `expect` per move is slow. */
function checkedMove(before: State, move: Play): State {
  const result = move.type === 'tap' ? tap(before, move.cell) : shuffle(before);
  if (!result.ok) throw new Error(`refused: ${result.reason}`);
  const { state, events } = result;
  const problems: string[] = [];
  const check = (ok: boolean, what: string) => {
    if (!ok) problems.push(what);
  };
  check(
    state.grid.every((exp) => Number.isInteger(exp) && exp >= 1),
    'the board is always full',
  );
  check(state.shuffles >= 0 && state.shuffles <= MAX_SHUFFLES, 'shuffles stay from 0 to 3');
  check(Math.max(...state.grid) <= state.top, 'no block is above the largest one made');
  const stuck = !hasMove(state.grid);
  check(state.over === (stuck && state.shuffles === 0), 'over exactly when stuck with no shuffle left');
  check(isStuck(state) === (stuck && !state.over), 'stuck in between');
  if (move.type === 'shuffle') {
    check([...state.grid].sort().join() === [...before.grid].sort().join(), 'a shuffle keeps the blocks');
    check(!stuck && state.shuffles === before.shuffles - 1, 'a shuffle costs one and frees the board');
    check(state.score === before.score, 'a shuffle scores nothing');
  } else {
    const gained = events.reduce((sum, e) => sum + (e.type === 'merge' || e.type === 'floor' ? e.gained : 0), 0);
    check(gained > 0 && state.score === before.score + gained, 'the score grows by the merge and the floor');
    check(state.moves === before.moves + 1, 'a tap is one move');
    check(floorOf(state.top) >= floorOf(before.top), 'the floor never sinks');
    check(Math.min(...state.grid) >= floorOf(state.top), 'no block is under the floor');
    check(nextMilestone(state.top) > state.top, 'the goal is ahead');
    const merge = events[0];
    if (merge?.type !== 'merge') throw new Error('a tap starts with a merge');
    const sum = blockValue(before.grid[indexOf(move.cell)] as Exponent) * (merge.from.length + 1);
    check(blockValue(merge.exp) >= sum && blockValue(merge.exp) < 2 * sum, 'the block holds its group');
  }
  if (problems.length > 0) throw new Error(`${problems.join('; ')}: ${JSON.stringify({ before, move })}`);
  return state;
}

describe('games played at random from seeds', { timeout: 60_000 }, () => {
  // Up to 60 moves of each game, half of them from a late board; whole games are the next test's.
  it('1 000 games keep every invariant, replay exactly, and continue exactly from a save', () => {
    for (let seed = 0; seed < 1000; seed++) {
      const roll = dice(seed + 7_000_000);
      const start = startState(seed);
      const moves: Play[] = [];
      let state = start;
      let resumed: State | undefined;
      for (let i = 0; i < 60 && !state.over; i++) {
        const move = choose(state, roll(0, COLS * ROWS - 1));
        moves.push(move);
        state = checkedMove(state, move);
        if (resumed) resumed = tapMerge.apply(resumed, move);
        else if (i === 20) {
          resumed = restore(JSON.parse(JSON.stringify(state))) ?? undefined;
          if (!resumed) throw new Error(`seed ${seed}: its own save is refused`);
        }
      }
      expect(moves.reduce(tapMerge.apply, start), `seed ${seed}, replayed`).toEqual(state);
      if (resumed) expect(resumed, `seed ${seed}, from a save`).toEqual(state);
    }
  });

  it('every game ends', () => {
    for (let seed = 1; seed <= 5; seed++) {
      const roll = dice(seed);
      let state = tapMerge.init(seed);
      while (!state.over && state.moves < 20_000) state = checkedMove(state, choose(state, roll(0, COLS * ROWS - 1)));
      expect(state.over, `seed ${seed} after ${state.moves} taps`).toBe(true);
    }
  });

  it("a refused move changes nothing, and v1's seeds give v1's games", () => {
    const game = tapMerge.init(123);
    expect(tapMerge.apply(game, { type: 'shuffle' })).toBe(game);
    expect(tapMerge.apply(game, { type: 'tap', cell: { col: 9, row: 0 } })).toBe(game);
    // Drawn with v1's own code (3193b16): newGame(123).
    expect(game.grid.join('')).toBe('31211333322311212212211123123231223');
  });
});

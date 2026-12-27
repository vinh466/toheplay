// The board on its canvas: draws a state and animates what the rules say happened. It decides no rule: game.ts calls
// `tap` and `shuffle` and hands the events here. Blocks are placed in board units (layout.ts), so a resize moves
// nothing; every block is a kept picture (block-picture.ts), so a frame is one image copy per block. The feel is
// v1's, in tiers: the rarer the moment, the bigger the answer (docs/product/games/tap-merge.md, "Feel").
import type { Locale, Theme } from '@toheplay/game-sdk';
import { formatCompact, type Haptics, prefersReducedMotion, type Sound } from '@toheplay/game-ui';
import {
  cellAt as cellUnder,
  createLoop,
  createParticles,
  createShake,
  createStage,
  createTextureCache,
  createTweens,
  type Easing,
  ease,
  onPointer,
  type Point,
  roundedRect,
} from '@toheplay/game-ui/canvas';
import {
  blocks,
  type Cell,
  COLS,
  type Exponent,
  floorOf,
  type GameEvent,
  indexOf,
  type Move,
  matches,
  ROWS,
  type State,
} from '../rules/index.ts';
import { blockPicture, boardShapes, FONT } from './block-picture.ts';
import type { Copy } from './copy.ts';
import { blockLabel } from './format.ts';
import { ICON_BOX, iconPath } from './icons.ts';
import { centerOf, gridOf, type Layout, layoutBoard } from './layout.ts';
import { BOARD, blockStyle, PALETTES, type PaletteId } from './palette.ts';

/** "Gom 7!" from this many absorbed blocks on (about 1 tap in 20), and a bigger cheer from HUGE_MERGE. */
const BIG_MERGE = 6;
const HUGE_MERGE = 9;
/** A new largest block is announced from 64 on, and shakes the board from 512 on. */
const CHEER_TOP: Exponent = 6;
const SHAKE_TOP: Exponent = 9;
/** A group is pulled in like a ripple: each step farther from the tapped block starts this much later, up to 6. */
const RIPPLE_MS = 45;
/** Blocks that leave under a rising floor pop one after another, this far apart. */
const FAREWELL_MS = 70;
/** A banner waits until the one before has risen this long, so two never cover each other. */
const BANNER_GAP_MS = 520;
const TEXT_MS = 700;
const FRONT = 2;

type Merge = Extract<GameEvent, { type: 'merge' }>;
type Fill = Extract<GameEvent, { type: 'fill' }>;
type FloorRise = Extract<GameEvent, { type: 'floor' }>;

interface Block {
  exp: Exponent;
  /** Its place in board units; row 0 is the bottom one. */
  col: number;
  row: number;
  scale: number;
  /** Degrees. */
  angle: number;
  alpha: number;
  /** How far it is lifted under the finger, on its way to where `aim` wants it. */
  lift: number;
  /** Higher ones are drawn later; from FRONT on, over the particles too. */
  layer: number;
}

interface FloatingText {
  readonly lines: readonly string[];
  readonly at: Point;
  readonly color: string;
  readonly size: number;
  readonly rise: number;
  progress: number;
}

export interface BoardOptions {
  readonly canvas: HTMLCanvasElement;
  /** Floats for the effects, never the rules' (`effectsRandom`). */
  readonly random: () => number;
  readonly sound: Sound;
  readonly haptics: Haptics;
  readonly copy: Copy;
  readonly locale: Locale;
  readonly theme: Theme;
  readonly palette: PaletteId;
  /** The player pressed and let go on one block. */
  onTap(cell: Cell): void;
  /** The running score while a move resolves. */
  onScore(score: number): void;
  /** A new largest block; `earned` when it brought a shuffle. */
  onTop(earned: boolean): void;
  onFloor(): void;
  /** What a banner says, for readers that do not see the canvas. */
  announce(text: string): void;
}

export interface Board {
  /** Draws a whole state at once: a start, a resume, a new game. Ends any animation under way. */
  show(state: State): void;
  /** Animates a move's events; `false` when `show` ended it first. */
  play(events: readonly GameEvent[], state: State, scoreBefore: number): Promise<boolean>;
  /** A block with no equal neighbour refuses the tap. */
  reject(cell: Cell): void;
  /** A hand that points at a block, until it is called with `null` or a move plays. */
  point(cell: Cell | null): void;
  /** Big words over the board, with confetti: a record passed, a level done. `false` when a new game cut it short. */
  celebrate(words: string): Promise<boolean>;
  /** Keyboard: moves the aim by whole cells. */
  nudge(columns: number, rows: number): void;
  readonly aimed: Cell | null;
  setTheme(theme: Theme): void;
  setPalette(palette: PaletteId): void;
  /** Time runs, or stands still, animations included: the hub's resume and pause. */
  start(): void;
  stop(): void;
}

const same = (a: Cell | null, b: Cell | null) => a?.col === b?.col && a?.row === b?.row;
const mix = (from: number, to: number, t: number) => from + (to - from) * t;

export function createBoard(options: BoardOptions): Board {
  const { sound, haptics, copy, locale, random } = options;
  const stage = createStage(options.canvas);
  const { ctx } = stage;
  const pictures = createTextureCache({ dpr: () => stage.dpr });
  const particles = createParticles({ random });
  const loop = createLoop((dt, time) => tick(dt, time));
  const tweens = createTweens(() => loop.time);
  const shake = createShake({ now: () => loop.time, random });

  let { theme, palette } = options;
  let layout: Layout = layoutBoard(stage.width, stage.height);
  let shapes = boardShapes(layout);
  let state: State | null = null;
  const cells = new Map<number, Block>();
  /** Every block on the canvas: those of `cells`, and those on their way out. */
  const shown = new Set<Block>();
  let texts: FloatingText[] = [];
  let aim: { readonly cell: Cell; readonly group: readonly Cell[] } | null = null;
  let hand: { readonly cell: Cell; bob: number } | null = null;
  let dim = 0;
  let busy = false;
  let bannerFree = 0;
  /** Something changed that no tween tells: the next frame draws. An idle board draws nothing and saves the battery. */
  let stale = true;

  // ------------------------------------------------------------------ drawing

  const repaint = () => {
    pictures.clear();
    stale = true;
  };
  stage.onResize(() => {
    layout = layoutBoard(stage.width, stage.height);
    shapes = boardShapes(layout);
    pictures.clear();
    // At once: a new size empties the canvas, and the next frame would be one too late.
    draw(loop.time);
  });
  // The numbers were drawn in the fallback font until the look's own arrived.
  void document.fonts.load(`700 24px ${FONT}`, '0123456789KM').then(repaint, () => {});

  function drawBlock(block: Block): void {
    const { x, y } = centerOf(layout, block);
    const scale = block.scale * block.lift;
    if (scale <= 0 || block.alpha <= 0) return;
    ctx.save();
    ctx.translate(x, y);
    if (block.angle !== 0) ctx.rotate((block.angle * Math.PI) / 180);
    if (scale !== 1) ctx.scale(scale, scale);
    ctx.globalAlpha = Math.min(1, block.alpha);
    const picture = blockPicture(layout, blockLabel(block.exp), blockStyle(block.exp, theme, palette));
    const { originX, originY, width, height, paint } = picture;
    pictures.draw(ctx, String(block.exp), -originX, -originY, width, height, paint);
    ctx.restore();
  }

  function drawAim(): void {
    if (!aim) return;
    const { cell, gap } = layout;
    const side = cell - gap + 4;
    ctx.strokeStyle = BOARD[theme].press;
    ctx.lineWidth = Math.max(3, cell * 0.05);
    ctx.beginPath();
    for (const at of aim.group) {
      const { x, y } = centerOf(layout, at);
      roundedRect(ctx, x - side / 2, y - side / 2, side, side, cell * 0.22);
    }
    ctx.stroke();
  }

  function drawTexts(): void {
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = BOARD[theme].outline;
    for (const text of texts) {
      const t = ease.cubicOut(text.progress);
      const size = text.size * mix(0.7, 1.1, t);
      ctx.globalAlpha = 1 - t;
      ctx.font = `700 ${size}px ${FONT}`;
      ctx.lineWidth = Math.max(3, size / 5);
      ctx.fillStyle = text.color;
      for (const [i, line] of text.lines.entries()) {
        const y = text.at.y - text.rise * t + (i - (text.lines.length - 1) / 2) * size * 1.2;
        ctx.strokeText(line, text.at.x, y);
        ctx.fillText(line, text.at.x, y);
      }
    }
    ctx.restore();
  }

  let handShape: Path2D | undefined;
  function drawHand(): void {
    if (!hand) return;
    handShape ??= new Path2D(iconPath('hand-pointing'));
    const { x, y } = centerOf(layout, hand.cell);
    const size = layout.cell * 0.6;
    ctx.save();
    ctx.translate(x + layout.cell * 0.2 - size / 2, y + layout.cell * 0.05 + hand.bob * 12);
    ctx.scale(size / ICON_BOX, size / ICON_BOX);
    ctx.lineJoin = 'round';
    ctx.lineWidth = 28;
    ctx.strokeStyle = BOARD[theme].outline;
    ctx.stroke(handShape);
    ctx.fillStyle = BOARD[theme].score;
    ctx.fill(handShape);
    ctx.restore();
  }

  function draw(time: number): void {
    stage.clear();
    const offset = shake.offset(time, Math.min(layout.width, layout.height));
    ctx.save();
    ctx.translate(offset.x, offset.y);
    ctx.fillStyle = BOARD[theme].board;
    ctx.fill(shapes.panel);
    ctx.fillStyle = BOARD[theme].cell;
    ctx.fill(shapes.cells);
    const order = [...shown].sort((a, b) => a.layer - b.layer);
    for (const block of order) if (block.layer < FRONT) drawBlock(block);
    // Dots have their block's colour: over it, they would eat its number while it swells.
    particles.draw(ctx);
    for (const block of order) if (block.layer >= FRONT) drawBlock(block);
    drawAim();
    drawHand();
    if (dim > 0) {
      ctx.globalAlpha = dim;
      ctx.fillStyle = BOARD[theme].dim;
      ctx.fillRect(-20, -20, layout.width + 40, layout.height + 40);
      ctx.globalAlpha = 1;
    }
    drawTexts();
    ctx.restore();
  }

  /** Moves every block towards the lift the aim asks for; `true` while one is still on its way. */
  function settleLifts(dt: number): boolean {
    let moving = false;
    const lifted = new Set(aim?.group.map(indexOf));
    // Blocks that would merge rise; a block alone sinks a little.
    const height = lifted.size > 1 ? 1.08 : 0.94;
    for (const [index, block] of cells) {
      const goal = lifted.has(index) ? height : 1;
      if (block.lift === goal) continue;
      const next = mix(block.lift, goal, Math.min(1, dt * 28));
      block.lift = Math.abs(next - goal) < 0.002 ? goal : next;
      moving = true;
    }
    return moving;
  }

  function tick(dt: number, time: number): void {
    const alive = stale || tweens.size > 0 || particles.size > 0 || shake.active;
    tweens.update(time);
    particles.update(dt);
    if (settleLifts(dt) || alive) {
      stale = false;
      draw(time);
    }
  }

  // ------------------------------------------------------------------ small animations

  /** `apply` from 0 to 1 over `ms`. */
  const run = (ms: number, apply: (t: number) => void, easing: Easing = ease.linear, delay = 0) =>
    tweens.add({ from: 0, to: 1, duration: ms, delay, easing, onUpdate: apply });
  const all = async (steps: readonly Promise<boolean>[]) => (await Promise.all(steps)).every(Boolean);

  function write(lines: readonly string[], at: Point, color: string, size: number, rise: number): void {
    const text: FloatingText = { lines, at, color, size: Math.round(size), rise, progress: 0 };
    texts.push(text);
    void run(TEXT_MS * (lines.length > 1 ? 1.4 : 1), (t) => {
      text.progress = t;
    }).then(() => {
      texts = texts.filter((other) => other !== text);
      stale = true;
    });
  }

  /** Words that rise over the board, the big ones from its middle, one after another. Returns the wait before it. */
  function banner(lines: readonly string[], color: string, big = false): number {
    // Each line but "+1 lượt xáo" ends with its own mark.
    options.announce(lines.join(' '));
    const wait = Math.max(0, bannerFree - loop.time);
    bannerFree = loop.time + wait + BANNER_GAP_MS;
    void tweens.wait(wait).then((finished) => {
      if (!finished) return;
      const { cell, width, y } = layout;
      const at = { x: width / 2, y: y + cell * (big ? ROWS / 2 : 1.4) };
      // As wide as the board at most: "Khối mới: 512K!" is long at a large size.
      const longest = Math.max(...lines.map((line) => line.length));
      write(lines, at, color, Math.min(cell * (big ? 0.5 : 0.4), (cell * COLS * 1.6) / longest), cell * 0.9);
    });
    return wait;
  }

  const wobble = (block: Block, degrees: number, swings: number, ms: number) =>
    run(ms, (t) => {
      block.angle = t === 1 ? 0 : Math.sin(t * swings * Math.PI * 2) * degrees * (1 - t);
    });

  const burst = (at: Cell, exp: Exponent, count: number) => {
    const { x, y } = centerOf(layout, at);
    particles.burst(x, y, blockStyle(exp, theme, palette).fill, { count });
  };

  const confetti = (count?: number) => {
    const colors = PALETTES[palette].map((style) => style.fill);
    particles.confetti(layout.width, colors, count);
  };

  /** "+points": in full while short, then shortened, so it never covers the board. */
  const points = (value: number) => `+${formatCompact(value, 6, locale)}`;

  // ------------------------------------------------------------------ the blocks

  function add(exp: Exponent, col: number, row: number): Block {
    const block: Block = { exp, col, row, scale: 1, angle: 0, alpha: 1, lift: 1, layer: 1 };
    shown.add(block);
    return block;
  }

  function take(cell: Cell): Block | undefined {
    const block = cells.get(indexOf(cell));
    cells.delete(indexOf(cell));
    return block;
  }

  // ------------------------------------------------------------------ a move

  /** The smallest value that still comes: notes climb from it, so they stay pleasant however big the blocks get. */
  const note = (exp: Exponent) => exp - floorOf(state?.top ?? 1) + 1;

  async function animateMerge(merge: Merge): Promise<boolean> {
    const pulled = merge.from.map(async (cell, i) => {
      const block = take(cell);
      if (!block) return true;
      block.layer = 0;
      const { col, row } = block;
      const delay = Math.min((merge.steps[i] ?? 1) - 1, 6) * RIPPLE_MS;
      const done = await run(
        130,
        (t) => {
          block.col = mix(col, merge.into.col, t);
          block.row = mix(row, merge.into.row, t);
          block.scale = mix(1, 0.6, t);
        },
        ease.backIn,
        delay,
      );
      shown.delete(block);
      return done;
    });
    if (!(await all(pulled))) return false;

    const target = cells.get(indexOf(merge.into));
    if (!target) return true;
    target.exp = merge.exp;
    target.layer = FRONT;
    burst(merge.into, merge.exp, 8 + Math.min(merge.from.length * 3, 16));
    const { x, y } = centerOf(layout, merge.into);
    const { cell } = layout;
    const colors = BOARD[theme];
    write([points(merge.gained)], { x, y: y - cell * 0.45 }, colors.score, cell * 0.32, cell * 0.7);
    sound.play('merge', note(merge.exp));
    haptics.play('bump');
    if (merge.from.length >= BIG_MERGE) {
      const gathered = merge.from.length + 1;
      const huge = merge.from.length >= HUGE_MERGE;
      banner([copy.gathered(gathered)], huge ? colors.bigCheer : colors.cheer);
      sound.play('combo', Math.min(gathered, 12));
      haptics.play('success');
      if (huge) shake.start('small');
    }
    // It swells on while the board falls: that moves its row, this its size.
    void tweens
      .add({
        from: 1,
        to: 1.22,
        duration: 90,
        yoyo: true,
        easing: ease.quadOut,
        onUpdate: (scale) => {
          target.scale = scale;
        },
      })
      .then(() => {
        target.layer = 1;
      });
    return true;
  }

  function animateFall(moves: readonly Move[]): Promise<boolean> {
    // Bottom-up in each column (the rules' order), so a block never lands on one that has yet to leave.
    const falling = moves.map((move) => {
      const block = take(move.from);
      if (block) cells.set(indexOf(move.to), block);
      return { block, from: move.from.row, to: move.to.row };
    });
    return all(
      falling.map(({ block, from, to }) =>
        run(
          120 + (from - to) * 45,
          (t) => {
            if (block) block.row = mix(from, to, t);
          },
          ease.bounceOut,
        ),
      ),
    );
  }

  function animateFill(fresh: Fill['blocks']): Promise<boolean> {
    return all(
      fresh.map(({ at, exp, drop }) => {
        const block = add(exp, at.col, at.row + drop);
        block.alpha = 0;
        cells.set(indexOf(at), block);
        void run(120, (t) => {
          block.alpha = t;
        });
        return run(
          140 + drop * 50,
          (t) => {
            block.row = mix(at.row + drop, at.row, t);
          },
          ease.quadIn,
        );
      }),
    );
  }

  function animateShuffle(moves: readonly Move[]): Promise<boolean> {
    sound.play('pop');
    haptics.play('success');
    const flying = moves.map((move) => ({ move, block: take(move.from) }));
    for (const { move, block } of flying) if (block) cells.set(indexOf(move.to), block);
    return all(
      flying.map(({ move: { from, to }, block }) =>
        run(
          380,
          (t) => {
            if (!block) return;
            block.col = mix(from.col, to.col, t);
            block.row = mix(from.row, to.row, t);
          },
          ease.sineInOut,
        ),
      ),
    );
  }

  function announceTop(exp: Exponent, earned: boolean): void {
    if (exp < CHEER_TOP && !earned) return;
    banner([copy.newTop(blockLabel(exp)), ...(earned ? [copy.earned] : [])], BOARD[theme].cheer);
    sound.play('combo', Math.min(note(exp), 12));
    if (exp >= SHAKE_TOP) {
      shake.start('small');
      haptics.play('success');
    }
  }

  /** The biggest moment of a game, four or five times in it: the smallest blocks say goodbye. */
  async function animateFloor(floor: FloorRise): Promise<boolean> {
    const lines = [copy.farewell(floor.retired.map(blockLabel)), ...(floor.gained > 0 ? [points(floor.gained)] : [])];
    if (!(await tweens.wait(banner(lines, BOARD[theme].bigCheer, true)))) return false;
    sound.play('levelUp');
    haptics.play('celebrate');
    shake.start('medium');
    return all(
      floor.cleared.map(async ({ at, exp }, i) => {
        const block = take(at);
        if (!block) return true;
        block.layer = FRONT + 1;
        if (!(await tweens.wait(180 + Math.min(i, 10) * FAREWELL_MS))) return false;
        burst(at, exp, 10);
        sound.play('merge', 4 + i);
        const swell = await run(90, (t) => {
          block.scale = mix(1, 1.25, t);
        });
        const gone =
          swell &&
          (await run(
            170,
            (t) => {
              block.scale = Math.max(0, mix(1.25, 0, t));
              block.alpha = 1 - t;
              block.angle = 90 * t;
            },
            ease.backIn,
          ));
        shown.delete(block);
        return gone;
      }),
    );
  }

  async function animateOver(record: boolean): Promise<boolean> {
    const { dimAlpha } = BOARD[theme];
    const dimmed = run(400, (t) => {
      dim = dimAlpha * t;
    });
    if (!(await dimmed)) return false;
    for (const block of cells.values()) void wobble(block, 4, 1, 280);
    if (record) {
      confetti();
      sound.play('fanfare');
      haptics.play('success');
    }
    return tweens.wait(450);
  }

  async function animate(events: readonly GameEvent[], scoreBefore: number): Promise<boolean> {
    let score = scoreBefore;
    let falling: Promise<boolean> = Promise.resolve(true);
    for (const event of events) {
      let done = true;
      switch (event.type) {
        case 'merge':
          done = await animateMerge(event);
          score += event.gained;
          if (done) options.onScore(score);
          break;
        case 'fall':
          // The old blocks fall while the new ones slide in.
          falling = animateFall(event.moves);
          break;
        case 'fill':
          done = await all([falling, animateFill(event.blocks)]);
          break;
        case 'top':
          announceTop(event.exp, event.earned);
          options.onTop(event.earned);
          break;
        case 'floor':
          done = await animateFloor(event);
          score += event.gained;
          if (done) {
            options.onScore(score);
            options.onFloor();
          }
          break;
        case 'shuffle':
          done = await animateShuffle(event.moves);
          break;
        case 'stuck':
          sound.play('error');
          options.announce(copy.stuck);
          break;
        case 'over':
          done = await animateOver(event.record);
          break;
      }
      if (!done) return false;
    }
    return true;
  }

  // ------------------------------------------------------------------ the finger

  /** Marks a block and the ones a tap on it would absorb. Under a finger, a group that would merge also ticks. */
  function setAim(cell: Cell | null, touch = false): void {
    const wanted = busy || !state || state.over ? null : cell;
    if (same(wanted, aim?.cell ?? null)) return;
    aim = wanted && state ? { cell: wanted, group: [wanted, ...matches(state.grid, wanted)] } : null;
    stale = true;
    if (touch && aim && aim.group.length > 1) haptics.play('tap');
  }

  const under = (point: Point): Cell | null => {
    const at = cellUnder(gridOf(layout), point);
    return at ? { col: at.column, row: ROWS - 1 - at.row } : null;
  };
  onPointer(options.canvas, {
    down: (point) => setAim(under(point), true),
    // Sliding to another block moves the aim; letting go plays the block under the finger if it is still aimed.
    move: (point) => setAim(under(point), true),
    up: (point, cancelled) => {
      const cell = under(point);
      const aimed = aim?.cell ?? null;
      setAim(null);
      if (!cancelled && cell && same(cell, aimed)) options.onTap(cell);
    },
  });

  return {
    show(next) {
      tweens.cancelAll();
      particles.clear();
      texts = [];
      cells.clear();
      shown.clear();
      state = next;
      busy = false;
      bannerFree = 0;
      dim = next.over ? BOARD[theme].dimAlpha : 0;
      hand = null;
      setAim(null);
      for (const { cell, exp } of blocks(next.grid)) cells.set(indexOf(cell), add(exp, cell.col, cell.row));
      stale = true;
    },
    async play(events, next, scoreBefore) {
      setAim(null);
      hand = null;
      busy = true;
      if (!(await animate(events, scoreBefore))) return false;
      state = next;
      busy = false;
      stale = true;
      return true;
    },
    reject(cell) {
      sound.play('error');
      haptics.play('error');
      const block = cells.get(indexOf(cell));
      if (block) void wobble(block, 9, 3, 320);
    },
    point(cell) {
      hand = cell ? { cell, bob: 0 } : null;
      stale = true;
      const pointing = hand;
      if (!pointing || prefersReducedMotion()) return;
      const bob = async () => {
        while (hand === pointing) {
          const step = { from: 0, to: 1, duration: 520, yoyo: true, easing: ease.sineInOut };
          const go = (value: number) => {
            pointing.bob = value;
          };
          if (!(await tweens.add({ ...step, onUpdate: go }))) return;
        }
      };
      void bob();
    },
    celebrate(words) {
      const wait = banner([words], BOARD[theme].bigCheer, true);
      sound.play('fanfare');
      haptics.play('celebrate');
      confetti(36);
      return tweens.wait(wait + TEXT_MS);
    },
    nudge(columns, rows) {
      const from = aim?.cell ?? { col: 2, row: 3 };
      const step = aim ? { col: from.col + columns, row: from.row + rows } : from;
      setAim({ col: Math.max(0, Math.min(COLS - 1, step.col)), row: Math.max(0, Math.min(ROWS - 1, step.row)) });
    },
    get aimed() {
      return aim?.cell ?? null;
    },
    setTheme(next) {
      theme = next;
      if (dim > 0) dim = BOARD[theme].dimAlpha;
      repaint();
    },
    setPalette(next) {
      palette = next;
      repaint();
    },
    start: () => loop.start(),
    stop: () => loop.stop(),
  };
}

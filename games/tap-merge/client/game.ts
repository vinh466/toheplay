// Chạm Ghép on the page: the HUD, the goal line, the board and the sheets around one game of Vô Tận. The rules decide
// (rules/), the board draws (board.ts), and this file passes moves from one to the other and keeps the save. The game
// opens on its board: a game under way goes on, and a new player learns from two lines and a hand (packet tap-merge).
import type { Session, Theme } from '@toheplay/game-sdk';
import { applyTheme, bump, createHaptics, createHud, createSound, formatCompact, formatScore } from '@toheplay/game-ui';
import { effectsRandom } from '@toheplay/game-ui/canvas';
import { nextUint32, rngFromSeed } from '@toheplay/rules';
import {
  type Cell,
  cellAt,
  floorOf,
  isStuck,
  matches,
  newGame,
  nextMilestone,
  type State,
  shuffle,
  type TapResult,
  tap,
} from '../rules/index.ts';
import { createBoard } from './board.ts';
import { copyFor } from './copy.ts';
import { el, miniBlock, openSheet, sheetOpen } from './dom.ts';
import { blockLabel } from './format.ts';
import { icon } from './icons.ts';
import { PALETTE_IDS, type PaletteId } from './palette.ts';
import { readSave, type Save } from './save.ts';

/** The longest number a score box holds at 360 px, in characters: `9 999 999`. */
const SCORE_CHARS = 9;
/** Moves a new player makes before the goal line takes the hints' place. */
const LESSONS = 2;
const NOTE_MS = 2_600;

export function startGame(session: Session, root: HTMLElement): void {
  const { locale } = session;
  const copy = copyFor(locale);
  const sound = createSound({ muted: session.muted });
  const haptics = createHaptics({ enabled: !session.muted });
  let theme: Theme = session.theme;
  applyTheme(theme);

  let save: Save = readSave(session.lastSave);
  // Every game of this session takes its seed from the session's (contract §9).
  let seeds = rngFromSeed(session.seed);
  const freshGame = (): State => {
    const draw = nextUint32(seeds);
    seeds = draw.state;
    return newGame(draw.value, save.best);
  };
  const waiting = save.games.classic;
  let state: State = waiting && !waiting.over ? waiting : freshGame();
  let lessons = save.taught ? LESSONS : 0;
  let moving = false;
  let paused = false;

  // ------------------------------------------------------------------ the page

  const hud = createHud({ parent: root });
  const scores = hud.score(
    { score: copy.score, best: copy.best },
    { format: (value) => formatCompact(value, SCORE_CHARS, locale) },
  );
  const shuffleWord = el('span', 'button-word');
  const shuffleCount = el('span');
  const shuffleButton = el(
    'button',
    'shuffle',
    shuffleWord,
    el('span', 'shuffle-count', icon('shuffle'), shuffleCount),
  );
  shuffleButton.type = 'button';
  shuffleButton.id = 'shuffle';
  hud.center.append(shuffleButton);

  const goal = el('div', 'goal');
  const optionsButton = el('button', 'options', el('span', 'button-word', copy.options), icon('gear-six'));
  optionsButton.type = 'button';
  optionsButton.id = 'options';
  const canvas = el('canvas', 'board');
  canvas.id = 'board';
  canvas.tabIndex = 0;
  canvas.setAttribute('role', 'application');
  canvas.setAttribute('aria-label', copy.board);
  const note = el('p', 'note');
  note.setAttribute('role', 'status');
  const spoken = el('p', 'spoken');
  spoken.setAttribute('role', 'status');
  root.append(el('div', 'goal-row', goal, optionsButton), el('div', 'stage', canvas, note), spoken);

  const board = createBoard({
    canvas,
    random: effectsRandom(session.seed),
    sound,
    haptics,
    copy,
    locale,
    theme,
    palette: save.palette,
    onTap: (cell) => void move(() => tap(state, cell), cell),
    onScore: (score) => scores.set(score, true),
    onTop: (earned) => {
      if (earned) bump(shuffleButton);
    },
    onFloor: () => {
      showGoal();
      bump(goal);
    },
    announce: (text) => {
      spoken.textContent = text;
    },
  });

  // ------------------------------------------------------------------ what the page says

  let noteTimer: ReturnType<typeof setTimeout> | undefined;
  function say(text: string): void {
    note.textContent = text;
    clearTimeout(noteTimer);
    noteTimer = setTimeout(() => {
      note.textContent = '';
    }, NOTE_MS);
  }

  function showGoal(): void {
    if (lessons < LESSONS) {
      goal.removeAttribute('role');
      goal.removeAttribute('aria-label');
      goal.replaceChildren(el('span', 'lesson', lessons === 0 ? copy.learnTap : copy.learnGather));
      return;
    }
    const target = nextMilestone(state.top);
    const retired = floorOf(state.top);
    goal.replaceChildren(
      icon('target'),
      copy.goal,
      miniBlock(target, theme, save.palette),
      copy.goalThen,
      miniBlock(retired, theme, save.palette),
    );
    goal.setAttribute('role', 'img');
    goal.setAttribute('aria-label', copy.goalLabel(blockLabel(target), blockLabel(retired)));
    // One more new largest block reaches it.
    const near = target - state.top === 1;
    if (near && !goal.classList.contains('is-near')) bump(goal);
    goal.classList.toggle('is-near', near);
  }

  function showShuffle(): void {
    const stuck = isStuck(state) && !moving;
    shuffleWord.textContent = stuck ? copy.shuffleNow : copy.shuffle;
    shuffleCount.textContent = String(state.shuffles);
    shuffleButton.classList.toggle('is-urgent', stuck);
    shuffleButton.setAttribute('aria-label', copy.shuffleLabel(state.shuffles));
  }

  // ------------------------------------------------------------------ a move

  function keep(): void {
    // The best too: a player who leaves while the last move is shown keeps the record.
    const best = Math.max(save.best, state.score);
    save = { ...save, best, taught: lessons >= LESSONS, games: { classic: state } };
    session.save(save).catch(() => say(copy.saveFailed));
  }

  /** Plays one move: the rules answer at once and the save goes out, then the board shows what happened. */
  async function move(play: () => TapResult | ReturnType<typeof shuffle>, cell?: Cell): Promise<void> {
    if (moving || paused || sheetOpen(root)) return;
    const result = play();
    if (!result.ok) {
      if (result.reason === 'no_match' && cell) board.reject(cell);
      return;
    }
    const before = state;
    state = result.state;
    if (lessons < LESSONS) lessons += 1;
    // Saved before it is shown: a player who leaves in the middle of an animation keeps the move.
    keep();
    moving = true;
    showShuffle();
    if (!(await board.play(result.events, state, before.score))) return;
    moving = false;
    scores.set(state.score, true);
    showShuffle();
    showGoal();
    if (state.over) end(before);
    // Once a game, as it happens; the end card says it again.
    else if (state.best > 0 && before.score <= state.best && state.score > state.best) board.celebrateRecord();
  }

  /** Puts a game on the board: at the start, and for a new one. */
  function begin(next: State): void {
    state = next;
    moving = false;
    board.show(state);
    scores.setBest(state.best);
    scores.set(state.score);
    showShuffle();
    showGoal();
    if (lessons === 0) board.point(firstMove(state));
  }

  function restart(): void {
    begin(freshGame());
    keep();
  }

  // ------------------------------------------------------------------ the sheets

  function end(before: State): void {
    const record = state.score > before.best;
    const line = (label: string, value: Node | string) => el('p', 'result-line', el('span', '', label), value);
    openSheet(root, {
      title: record ? copy.record : copy.over,
      dismissable: false,
      content: [
        el('p', 'result-score', formatScore(state.score)),
        line(copy.best, el('strong', '', formatScore(save.best))),
        line(copy.largest, miniBlock(state.top, theme, save.palette)),
      ],
      actions: [{ label: copy.again, icon: 'arrow-counter-clockwise', primary: true, onClick: restart }],
    });
  }

  function openOptions(): void {
    openSheet(root, {
      title: copy.options,
      actions: [
        { label: copy.resume, primary: true, onClick: () => canvas.focus({ preventScroll: true }) },
        { label: copy.colours, icon: 'palette', value: copy.palettes[save.palette], onClick: openColours },
        { label: copy.howTo, icon: 'question', onClick: openHowTo },
        { label: copy.newGame, icon: 'arrow-counter-clockwise', onClick: askRestart },
      ],
    });
  }

  function openColours(): void {
    const choices = PALETTE_IDS.map((id) => {
      const input = el('input');
      input.type = 'radio';
      input.name = 'palette';
      input.checked = id === save.palette;
      input.addEventListener('change', () => pickPalette(id));
      const samples = el('span', 'samples', ...[1, 2, 3, 4, 5, 6, 7].map((exp) => miniBlock(exp, theme, id)));
      samples.setAttribute('aria-hidden', 'true');
      return el('label', 'choice', input, el('span', 'choice-name', copy.palettes[id]), samples);
    });
    openSheet(root, {
      title: copy.colours,
      content: [el('div', 'choices', ...choices)],
      actions: [{ label: copy.done, primary: true, onClick: () => {} }],
    });
  }

  function pickPalette(id: PaletteId): void {
    save = { ...save, palette: id };
    sound.play('click');
    board.setPalette(id);
    showGoal();
    keep();
  }

  function openHowTo(): void {
    openSheet(root, {
      title: copy.howTo,
      content: [el('ol', 'steps', ...copy.howToSteps.map((step) => el('li', '', step)))],
      actions: [{ label: copy.resume, primary: true, onClick: () => {} }],
    });
  }

  function askRestart(): void {
    if (state.moves === 0) {
      restart();
      return;
    }
    openSheet(root, {
      title: copy.restartTitle,
      content: [el('p', '', copy.restartBody)],
      actions: [
        { label: copy.restart, primary: true, onClick: restart },
        { label: copy.back, onClick: () => {} },
      ],
    });
  }

  // ------------------------------------------------------------------ input and the hub

  shuffleButton.addEventListener('click', () => {
    if (isStuck(state)) void move(() => shuffle(state));
    else if (!moving) say(copy.shuffleLater);
  });
  optionsButton.addEventListener('click', openOptions);
  const STEPS: Readonly<Record<string, readonly [columns: number, rows: number]>> = {
    ArrowLeft: [-1, 0],
    ArrowRight: [1, 0],
    ArrowUp: [0, 1],
    ArrowDown: [0, -1],
  };
  window.addEventListener('keydown', (event) => {
    // A sheet has its own keys, and a key with a modifier is the browser's.
    if (paused || sheetOpen(root) || event.altKey || event.ctrlKey || event.metaKey) return;
    const step = STEPS[event.key];
    if (step) {
      // The focus stays on a button after a sheet: the arrows bring it back to the board.
      canvas.focus({ preventScroll: true });
      board.nudge(...step);
    } else if (event.target instanceof HTMLButtonElement)
      return; // It answers Enter and Space itself.
    else if (event.key === 'Enter' || event.key === ' ') {
      const aimed = board.aimed;
      if (aimed && !event.repeat) void move(() => tap(state, aimed), aimed);
    } else return;
    event.preventDefault();
  });

  session.onPause(() => {
    paused = true;
    board.stop();
  });
  session.onResume(() => {
    paused = false;
    board.start();
  });
  session.onSettings((settings) => {
    sound.setMuted(settings.muted);
    haptics.setEnabled(!settings.muted);
    if (settings.theme === theme) return;
    theme = settings.theme;
    applyTheme(theme);
    board.setTheme(theme);
    showGoal();
  });

  begin(state);
  board.start();
  // The board the player sees first is already theirs: coming back finds the same one.
  keep();
}

/** A block that merges, for the hand: the biggest bunch on the board, so the first tap feels good. */
function firstMove(state: State): Cell | null {
  let best: { cell: Cell; size: number } | null = null;
  for (let index = 0; index < state.grid.length; index++) {
    const cell = cellAt(index);
    const size = matches(state.grid, cell).length;
    if (size > (best?.size ?? 0)) best = { cell, size };
  }
  return best?.cell ?? null;
}

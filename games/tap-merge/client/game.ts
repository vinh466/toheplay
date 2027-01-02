// Tap Merge on the page: the HUD, the goal line, the board and the sheets, around the game under way. The rules decide
// (rules/), progress.ts says what a move earns, the board draws (board.ts), and this file passes moves between them and
// keeps the save. The game opens on its main menu (menu.ts); behind it waits the game left under way, or Endless. A new
// player learns from two lines and a hand (packets tap-merge and tap-merge-modes).
import type { Session, Theme } from '@toheplay/game-sdk';
import { applyTheme, bump, createHaptics, createHud, createSound, formatCompact, formatScore } from '@toheplay/game-ui';
import { effectsRandom } from '@toheplay/game-ui/canvas';
import { nextUint32, rngFromSeed } from '@toheplay/rules';
import { DAILY_STARS, dailyGame, dailyStars, dayOf } from '../content/daily.ts';
import { LEVEL_BY_ID, type Level, nextJourneyLevel, nextLevel } from '../content/levels.ts';
import { BADGES, CARDS } from '../content/notebook.ts';
import {
  type Cell,
  cellAt,
  type Exponent,
  floorOf,
  isStuck,
  type Mode,
  matches,
  newGame,
  newLevelGame,
  nextMilestone,
  type State,
  shuffle,
  type TapResult,
  tap,
} from '../rules/index.ts';
import { createBoard } from './board.ts';
import { copyFor } from './copy.ts';
import { type ButtonOptions, closeSheet, el, miniBlock, openSheet, sheetOpen } from './dom.ts';
import { blockLabel } from './format.ts';
import { icon } from './icons.ts';
import type { Menu } from './menu.ts';
import { PALETTE_IDS, type PaletteId } from './palette.ts';
import { advance, begin, gameUnderWay, opened, type Progress } from './progress.ts';
import { readSave, type Save } from './save.ts';
import { openModes, openNotebook, type Screens, starRow } from './screens.ts';

/** The longest number a score box holds at 360 px, in characters: `9 999 999`. */
const SCORE_CHARS = 9;
/** Moves a new player makes before the goal line takes the hints' place. */
const LESSONS = 2;
const NOTE_MS = 2_600;

const SIDES = ['top', 'right', 'bottom', 'left'] as const;

export function startGame(session: Session, root: HTMLElement, menu: Menu): void {
  const { locale } = session;
  // Beside the board and the menu: what is inert behind a menu would take its sheets with it.
  const sheets = document.body;
  const copy = copyFor(locale);
  const sound = createSound({ muted: session.muted });
  const haptics = createHaptics({ enabled: !session.muted });
  let theme: Theme = session.theme;
  applyTheme(theme);

  let save: Save = readSave(session.lastSave);
  const today = () => dayOf(new Date());
  // Every game of Vô Tận in this session takes its seed from the session's (contract §9). A level and a day bring theirs.
  let seeds = rngFromSeed(session.seed);
  const freshGame = (): State => {
    const draw = nextUint32(seeds);
    seeds = draw.state;
    return newGame(draw.value, save.best);
  };
  let state: State = gameUnderWay(save, save.last, today()) ?? gameUnderWay(save, 'classic', today()) ?? freshGame();
  let lessons = save.taught ? LESSONS : 0;
  let moving = false;
  let paused = false;
  /** Opens the end card again, while the game on the board is over: the sheets go back to it. */
  let ended: (() => void) | null = null;
  /** What this game opened in the notebook, for its end card. */
  let newCards: Exponent[] = [];
  let newBadges: string[] = [];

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
    // Only in Vô Tận, where a new player starts: a level without its target on the screen could not be played.
    if (lessons < LESSONS && state.mode === 'classic') {
      goal.classList.remove('is-near');
      goal.removeAttribute('role');
      goal.removeAttribute('aria-label');
      goal.replaceChildren(el('span', 'lesson', lessons === 0 ? copy.learnTap : copy.learnGather));
      return;
    }
    const { words, label, near } = goalNow();
    goal.replaceChildren(...words);
    goal.setAttribute('role', 'img');
    goal.setAttribute('aria-label', label);
    if (near && !goal.classList.contains('is-near')) bump(goal);
    goal.classList.toggle('is-near', near);
  }

  /** The goal line of each way of playing: `near` when one more new largest block reaches it. */
  function goalNow(): { words: (Node | string)[]; label: string; near: boolean } {
    const block = (exp: Exponent) => miniBlock(exp, theme, save.palette);
    const moves = copy.moves(state.moves, state.moveLimit);
    const level = LEVEL_BY_ID.get(state.level ?? '');
    if (level) {
      const { three, two } = level.par;
      // What the level can still earn: until its block is made, the next tap counts.
      const taps = state.top >= level.target ? state.moves : state.moves + 1;
      const [stars, within] = taps <= three ? [3, three] : taps <= two ? [2, two] : [1, null];
      return {
        words: [icon('target'), block(level.target), copy.moves(state.moves, within), starRow(stars)],
        label: copy.journeyLabel(blockLabel(level.target), moves, stars),
        near: level.target - state.top === 1,
      };
    }
    if (state.mode === 'daily') {
      const next = DAILY_STARS.find((exp) => exp > state.top);
      const stars = next === undefined ? DAILY_STARS.length : DAILY_STARS.indexOf(next);
      return {
        words: [moves, ...(next === undefined ? [] : [block(next)]), starRow(stars)],
        label: copy.dailyLabel(moves, next === undefined ? null : blockLabel(next)),
        near: next !== undefined && next - state.top === 1,
      };
    }
    const target = nextMilestone(state.top);
    const retired = floorOf(state.top);
    return {
      words: [el('span', 'goal-word', icon('target'), copy.goal), block(target), copy.goalThen, block(retired)],
      label: copy.goalLabel(blockLabel(target), blockLabel(retired)),
      near: target - state.top === 1,
    };
  }

  function showShuffle(): void {
    const stuck = isStuck(state) && !moving;
    shuffleWord.textContent = stuck ? copy.shuffleNow : copy.shuffle;
    shuffleCount.textContent = String(state.shuffles);
    shuffleButton.classList.toggle('is-urgent', stuck);
    shuffleButton.setAttribute('aria-label', copy.shuffleLabel(state.shuffles));
  }

  // ------------------------------------------------------------------ a move

  function keep(next: Save): void {
    save = next;
    session.save(save).catch(() => say(copy.saveFailed));
  }

  /** Plays one move: the rules answer at once and the save goes out, then the board shows what happened. */
  async function move(play: () => TapResult | ReturnType<typeof shuffle>, cell?: Cell): Promise<void> {
    // A finished game takes no more moves, whatever became of its end card.
    if (moving || paused || menu.isOpen || ended || sheetOpen(sheets)) return;
    const result = play();
    if (!result.ok) {
      if (result.reason === 'no_match' && cell) board.reject(cell);
      return;
    }
    const before = state;
    state = result.state;
    if (lessons < LESSONS) lessons += 1;
    // Saved before it is shown: a player who leaves in the middle of an animation keeps the move and what it earned.
    const progress = advance(save, state, result.events, today());
    keep({ ...progress.save, taught: lessons >= LESSONS });
    newCards.push(...progress.newCards);
    newBadges.push(...progress.newBadges);
    moving = true;
    showShuffle();
    if (!(await board.play(result.events, state, before.score))) return;
    scores.set(state.score, true);
    showGoal();
    if (progress.done) {
      // A level ends with its board still full of moves: nothing more is played on it.
      if (progress.stars > 0 && !(await board.celebrate(doneWords(progress)))) return;
      moving = false;
      showShuffle();
      end(before, progress);
      return;
    }
    moving = false;
    showShuffle();
    for (const id of progress.newBadges) say(copy.newBadge(badgeTitle(id)));
    // The stamp waits for the last tap (v1's rule), and the stars alone would not say so.
    if (state.mode === 'daily' && dailyStars(state.top) > dailyStars(before.top))
      say(copy.dailyStar(dailyStars(state.top)));
    // Once a game, as it happens; the end card says it again.
    if (state.best > 0 && before.score <= state.best && state.score > state.best) void board.celebrate(copy.passedBest);
  }

  const badgeTitle = (id: string) => BADGES.find((badge) => badge.id === id)?.[locale].title ?? id;
  const doneWords = ({ stars }: Progress) =>
    stars === 0
      ? copy.over
      : state.mode === 'daily'
        ? copy.dailyDone
        : copy.levelCheer(LEVEL_BY_ID.get(state.level ?? '')?.index ?? 0);

  /** Puts a game on the board: at the start, for a new one, and when the way of playing changes. */
  function show(next: State): void {
    closeSheet(sheets);
    state = next;
    moving = false;
    ended = null;
    // The board a level or a day starts with may open cards of its own.
    const begun = begin(save, state, today());
    const found = opened(save, begun);
    newCards = [...found.newCards];
    newBadges = [...found.newBadges];
    keep(begun);
    board.show(state);
    scores.best.element.hidden = state.mode !== 'classic';
    scores.setBest(state.best);
    scores.set(state.score);
    showShuffle();
    showGoal();
    if (lessons === 0) board.point(firstMove(state));
    for (const id of newBadges) say(copy.newBadge(badgeTitle(id)));
  }

  /** Another game after a sheet: its buttons are gone, so the focus goes to the board. */
  function change(next: State): void {
    show(next);
    toBoard();
    canvas.focus({ preventScroll: true });
  }

  /** Goes on with a way of playing, or starts it. */
  function play(mode: Mode): void {
    const fresh = () =>
      mode === 'classic'
        ? freshGame()
        : mode === 'daily'
          ? dailyGame(today())
          : newLevelGame(nextJourneyLevel(save.levels));
    const waiting = gameUnderWay(save, mode, today());
    // Already on the board: only the sheet goes away.
    if (waiting !== state) change(waiting ?? fresh());
    else {
      closeSheet(sheets);
      toBoard();
    }
  }

  // ------------------------------------------------------------------ the main menu

  /** The board stands still while the hub says so or the menu is over it. */
  function settle(): void {
    root.inert = menu.isOpen;
    if (paused || menu.isOpen) board.stop();
    else board.start();
  }

  function toBoard(): void {
    menu.close();
    settle();
    canvas.focus({ preventScroll: true });
  }

  function toMenu(): void {
    closeSheet(sheets);
    const isUnderWay = !ended && state.moves > 0;
    menu.open([
      {
        id: 'play',
        label: isUnderWay ? copy.resume : copy.play,
        value: copy.modes[state.mode],
        primary: true,
        // A finished game has nothing to go on with: the next one of its kind begins.
        onClick: () => {
          if (paused) return;
          if (ended) return play(state.mode);
          // Entering is kept too: on another device the shelf then has it as the last game played.
          keep(save);
          toBoard();
        },
      },
      { label: copy.mode, icon: 'trophy', onClick: () => openModes(screens) },
      {
        label: copy.notebook,
        icon: 'cards',
        value: `${Object.keys(save.cards).length}/${CARDS.length}`,
        onClick: () => openNotebook(screens),
      },
      { label: copy.options, icon: 'gear-six', onClick: openMenuOptions },
      { label: copy.invite, onClick: () => session.invite() },
      { label: copy.leave, onClick: () => session.leave() },
    ]);
    settle();
  }

  /** What the phone's "back" does: out of a sheet, from the board to the menu, from the menu to the shelf. */
  function back(): boolean {
    const hadSheet = sheetOpen(sheets);
    if (hadSheet && (menu.isOpen || !ended)) {
      closeSheet(sheets);
      if (!menu.isOpen) canvas.focus({ preventScroll: true });
      return true;
    }
    if (menu.isOpen) return false;
    toMenu();
    return true;
  }

  /** The same way of playing from its start: another board of Vô Tận, the same level, the same day. */
  function restart(): void {
    const level = LEVEL_BY_ID.get(state.level ?? '');
    change(level ? newLevelGame(level) : state.mode === 'daily' ? dailyGame(today()) : freshGame());
  }

  // ------------------------------------------------------------------ the sheets

  const screens: Screens = {
    root: sheets,
    copy,
    locale,
    theme: () => theme,
    save: () => save,
    now: () => new Date(),
    play,
    playLevel: (level) => change(newLevelGame(level)),
    back: () => {
      if (menu.isOpen) return;
      if (ended) ended();
      else canvas.focus({ preventScroll: true });
    },
  };

  function end(before: State, { stars }: Progress): void {
    const line = (label: string, value: Node | string) => el('p', 'result-line', el('span', '', label), value);
    const level = LEVEL_BY_ID.get(state.level ?? '');
    const { title, content, actions } = level
      ? levelEnd(level, stars)
      : state.mode === 'daily'
        ? dailyEnd(stars)
        : classicEnd(before);
    const found = [
      ...(newCards.length > 0
        ? [
            line(
              copy.newCards,
              el(
                'span',
                'result-cards',
                ...[...newCards]
                  .sort((a, b) => a - b)
                  .slice(-4)
                  .map((exp) => miniBlock(exp, theme, save.palette)),
              ),
            ),
          ]
        : []),
      ...newBadges.map((id) => el('p', 'result-badge', icon('star'), copy.newBadge(badgeTitle(id)))),
    ];
    ended = () =>
      openSheet(sheets, {
        title,
        dismissable: false,
        content: [...content, line(copy.largest, miniBlock(state.top, theme, save.palette)), ...found],
        actions: [
          ...actions,
          { label: copy.changeMode, onClick: () => openModes(screens) },
          { label: copy.mainMenu, onClick: toMenu },
        ],
      });
    ended();

    function classicEnd(from: State) {
      return {
        title: state.score > from.best ? copy.record : copy.over,
        content: [
          el('p', 'result-score', formatScore(state.score)),
          line(copy.best, el('strong', '', formatScore(save.best))),
        ],
        actions: [again(copy.again, true)],
      };
    }
  }

  const again = (label: string, primary: boolean): ButtonOptions => ({
    label,
    icon: 'arrow-counter-clockwise',
    primary,
    onClick: restart,
  });

  function levelEnd(level: Level, stars: number) {
    // After a chapter's last level, the first one still to do in an open chapter.
    const onward = nextLevel(level) ?? nextJourneyLevel(save.levels);
    const following = stars > 0 && (onward.chapter === level.chapter || !save.levels[onward.id]) ? onward : null;
    return {
      title: stars > 0 ? copy.levelDone(level.chapter, level.index) : copy.levelStuck,
      content: [
        ...(stars > 0 ? [el('p', 'result-stars', starRow(stars, { label: copy.stars(stars) }))] : []),
        el('p', '', `${copy.moves(state.moves, null)}. ${copy.levelPar(level.par.three, level.par.two)}`),
      ],
      actions: following
        ? [
            { label: copy.nextLevel, primary: true, onClick: () => change(newLevelGame(following)) },
            again(copy.replayLevel, false),
          ]
        : [again(copy.replayLevel, true)],
    };
  }

  function dailyEnd(stars: number) {
    return {
      title: stars > 0 ? copy.dailyDone : copy.dailyMissed,
      content:
        stars > 0
          ? [
              el('p', 'result-stars', starRow(stars, { label: copy.stars(stars) })),
              el('p', 'result-score', formatScore(state.score)),
            ]
          : [el('p', '', copy.dailyMissedHint)],
      actions: [again(copy.dailyAgain, true)],
    };
  }

  function openOptions(): void {
    openSheet(sheets, {
      title: copy.options,
      actions: [
        { label: copy.resume, primary: true, onClick: () => canvas.focus({ preventScroll: true }) },
        { label: copy.mode, icon: 'trophy', value: copy.modes[state.mode], onClick: () => openModes(screens) },
        { label: copy.colours, icon: 'palette', value: copy.palettes[save.palette], onClick: openColours },
        { label: copy.howTo, icon: 'question', onClick: () => openHowTo(copy.resume) },
        soundSwitch(openOptions),
        { label: copy.newGame, icon: 'arrow-counter-clockwise', onClick: askRestart },
        { label: copy.mainMenu, onClick: toMenu },
      ],
    });
  }

  /** The options of the main menu: what holds for every game, and no game under way. */
  function openMenuOptions(): void {
    openSheet(sheets, {
      title: copy.options,
      actions: [
        { label: copy.colours, icon: 'palette', value: copy.palettes[save.palette], onClick: openColours },
        { label: copy.howTo, icon: 'question', onClick: () => openHowTo(copy.back) },
        soundSwitch(openMenuOptions),
        // The hub opens the game again in the other language, from the last save.
        { label: copy.otherLanguage, onClick: () => session.setLocale(locale === 'en' ? 'vi' : 'en') },
        { label: copy.back, onClick: () => {} },
      ],
    });
  }

  /** The sheet comes back with the switch turned. */
  const soundSwitch = (reopen: () => void): ButtonOptions => ({
    label: session.muted ? copy.soundOn : copy.soundOff,
    onClick: () => {
      session.setMuted(!session.muted);
      reopen();
    },
  });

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
    openSheet(sheets, {
      title: copy.colours,
      content: [el('div', 'choices', ...choices)],
      actions: [{ label: copy.done, primary: true, onClick: () => {} }],
    });
  }

  function pickPalette(id: PaletteId): void {
    keep({ ...save, palette: id });
    sound.play('click');
    board.setPalette(id);
    showGoal();
  }

  function openHowTo(close: string): void {
    openSheet(sheets, {
      title: copy.howTo,
      content: [el('ol', 'steps', ...copy.howToSteps.map((step) => el('li', '', step)))],
      actions: [{ label: close, primary: true, onClick: () => {} }],
    });
  }

  function askRestart(): void {
    if (state.moves === 0) {
      restart();
      return;
    }
    openSheet(sheets, {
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
    if (paused || menu.isOpen || sheetOpen(sheets) || event.altKey || event.ctrlKey || event.metaKey) return;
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
    settle();
  });
  session.onResume(() => {
    paused = false;
    settle();
  });
  session.onBack(back);
  const clearOfTheNotch = () => {
    for (const side of SIDES) document.body.style.setProperty(`--${side}`, `${session.insets[side]}px`);
  };
  clearOfTheNotch();
  session.onSettings((settings) => {
    clearOfTheNotch();
    sound.setMuted(settings.muted);
    haptics.setEnabled(!settings.muted);
    if (settings.theme === theme) return;
    theme = settings.theme;
    applyTheme(theme);
    board.setTheme(theme);
    showGoal();
  });

  // Kept at once: the board the player sees first is already theirs, and coming back finds the same one.
  show(state);
  toMenu();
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

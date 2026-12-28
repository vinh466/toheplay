// The sheets around the board: the ways of playing, the levels, the calendar and the notebook. Each is content for
// dom.ts's sheet and tells game.ts what the player chose; none of them changes the save. Kept thin on purpose: M8
// decides what a flow around games looks like (packet tap-merge-modes, D4).
import type { Locale, Theme } from '@toheplay/game-sdk';
import { formatScore } from '@toheplay/game-ui';
import { type Day, dayLabel, dayOf, recentDays } from '../content/daily.ts';
import {
  CHAPTERS,
  chapterLevels,
  chapterUnlocked,
  LEVEL_BY_ID,
  LEVELS,
  type Level,
  nextJourneyLevel,
} from '../content/levels.ts';
import { BADGES, CARDS } from '../content/notebook.ts';
import { DAILY_TAPS, dailyDateOf, type Mode } from '../rules/index.ts';
import type { Copy } from './copy.ts';
import { type ButtonOptions, button, el, miniBlock, openSheet } from './dom.ts';
import { blockLabel } from './format.ts';
import { type IconName, icon } from './icons.ts';
import { gameUnderWay } from './progress.ts';
import type { Save } from './save.ts';

/** What the sheets read and where they lead. */
export interface Screens {
  readonly root: HTMLElement;
  readonly copy: Copy;
  readonly locale: Locale;
  readonly theme: () => Theme;
  readonly save: () => Save;
  readonly now: () => Date;
  /** Goes on with a way of playing, or starts it when nothing is under way. */
  play(mode: Mode): void;
  playLevel(level: Level): void;
  /** Where the first sheet goes back to: the board, or the end card of the game just finished. */
  back(): void;
}

/** Stars, `of` of them, the first `count` full. `label` says the number where no words beside them do. */
export function starRow(count: number, { of = 3, label }: { of?: number; label?: string } = {}): HTMLElement {
  const row = el('span', 'stars');
  if (label) {
    row.setAttribute('role', 'img');
    row.setAttribute('aria-label', label);
  }
  for (let i = 0; i < of; i++) {
    const star = icon('star');
    star.classList.toggle('is-off', i >= count);
    row.append(star);
  }
  return row;
}

const MODE_ICON: Readonly<Record<Mode, IconName>> = { classic: 'trophy', journey: 'target', daily: 'timer' };

/** The ways of playing, each with where the player stands in it and the one thing to do next. */
export function openModes(screens: Screens): void {
  const { copy, root } = screens;
  const save = screens.save();
  const today = dayOf(screens.now());
  const under = (mode: Mode) => gameUnderWay(save, mode, today);
  const card = (mode: Mode, status: string, actions: readonly ButtonOptions[]) =>
    el(
      'section',
      'mode',
      el('h3', 'mode-name', icon(MODE_ICON[mode]), copy.modes[mode]),
      el('p', 'soft', copy.modeHints[mode]),
      el('p', 'mode-status', status),
      el('div', 'mode-actions', ...actions.map(button)),
    );

  const classic = under('classic');
  const level = LEVEL_BY_ID.get(under('journey')?.level ?? '');
  const daily = under('daily');
  const stars = Object.values(save.levels).reduce((sum, count) => sum + count, 0);
  const stamped = save.days[today] ?? 0;
  // Midnight has passed over the board: today's takes its place, and only the player may decide that.
  const old =
    save.last === 'daily' && !daily && !save.games.daily?.over ? dailyDateOf(save.games.daily?.level ?? null) : null;
  openSheet(root, {
    title: copy.mode,
    content: [
      card(
        'classic',
        classic && classic.moves > 0
          ? copy.playing(formatScore(classic.score))
          : save.best > 0
            ? copy.bestLine(formatScore(save.best))
            : '',
        [{ label: classic ? copy.resume : copy.play, primary: true, onClick: () => screens.play('classic') }],
      ),
      card(
        'journey',
        level
          ? copy.playingLevel(level.chapter, level.index, under('journey')?.moves ?? 0)
          : copy.starsOf(stars, LEVELS.length * 3),
        [
          {
            label: level ? copy.resume : stars > 0 ? copy.playNextLevel : copy.play,
            primary: true,
            onClick: () => screens.play('journey'),
          },
          { label: copy.chooseLevel, onClick: () => openLevels(screens) },
        ],
      ),
      card(
        'daily',
        daily
          ? copy.moves(daily.moves, DAILY_TAPS)
          : old
            ? copy.dailyOld(dayLabel(old))
            : stamped > 0
              ? copy.dailyStamped(stamped)
              : copy.dailyFresh,
        [
          {
            label: daily ? copy.resume : stamped > 0 ? copy.dailyAgain : copy.dailyPlay,
            primary: true,
            onClick: () => screens.play('daily'),
          },
          { label: copy.calendar, onClick: () => openCalendar(screens) },
        ],
      ),
    ],
    actions: [{ label: copy.back, onClick: screens.back }],
    onDismiss: screens.back,
  });
}

/** Every level by chapter, with its stars. */
export function openLevels(screens: Screens): void {
  const { copy, root, locale } = screens;
  const save = screens.save();
  const active = gameUnderWay(save, 'journey', dayOf(screens.now()))?.level;
  const next = nextJourneyLevel(save.levels);
  const chapters = CHAPTERS.map((chapter) => {
    const open = chapterUnlocked(chapter, save.levels);
    const stamps = chapterLevels(chapter.number).map((level) => {
      const stars = save.levels[level.id] ?? 0;
      const stamp = el('button', 'stamp', el('span', '', String(level.index)), starRow(stars));
      stamp.type = 'button';
      stamp.disabled = !open;
      stamp.classList.toggle('is-next', level.id === (active ?? next.id));
      stamp.setAttribute('aria-label', `${copy.level(chapter.number, level.index)}, ${copy.stars(stars)}`);
      stamp.addEventListener('click', () => openLevel(screens, level));
      return stamp;
    });
    return el(
      'section',
      'chapter',
      el('h3', '', copy.chapter(chapter.number, chapter[locale])),
      ...(open ? [] : [el('p', 'soft', copy.chapterLocked(chapter.unlockAt))]),
      el('div', 'stamps', ...stamps),
    );
  });
  openSheet(root, {
    title: copy.modes.journey,
    content: chapters,
    actions: [{ label: copy.back, onClick: () => openModes(screens) }],
    onDismiss: () => openModes(screens),
  });
}

/** One level: what to make, from what, and in how many taps. */
export function openLevel(screens: Screens, level: Level): void {
  const { copy, root, locale } = screens;
  const save = screens.save();
  const active = gameUnderWay(save, 'journey', dayOf(screens.now()));
  const here = active?.level === level.id;
  const other = active && !here && active.moves > 0 ? LEVEL_BY_ID.get(active.level ?? '') : undefined;
  const stars = save.levels[level.id] ?? 0;
  openSheet(root, {
    title: copy.level(level.chapter, level.index),
    content: [
      el('p', '', level.intro[locale]),
      el(
        'p',
        'level-goal',
        copy.levelGoal,
        miniBlock(level.target, screens.theme(), save.palette),
        starRow(stars, { label: copy.stars(stars) }),
      ),
      el('p', 'soft', copy.levelPar(level.par.three, level.par.two)),
      ...(other ? [el('p', 'warn', copy.levelBusy(other.chapter, other.index))] : []),
    ],
    actions: [
      here
        ? { label: copy.resume, primary: true, onClick: () => screens.play('journey') }
        : {
            label: stars > 0 ? copy.replayLevel : copy.playLevel,
            primary: true,
            onClick: () => screens.playLevel(level),
          },
      { label: copy.back, onClick: () => openLevels(screens) },
    ],
    onDismiss: () => openLevels(screens),
  });
}

/** The last four weeks, a stamp on each day played. A day without one is only empty. */
export function openCalendar(screens: Screens): void {
  const { copy, root } = screens;
  const { days } = screens.save();
  const recent = recentDays(28, screens.now());
  const cells = recent.map((day: Day, i) => {
    const stars = days[day] ?? 0;
    const cell = el(
      'li',
      'day',
      el('span', '', i === 0 || day.endsWith('01') ? dayLabel(day) : String(Number(day.slice(6)))),
      ...(stars > 0 ? [starRow(stars, { of: stars })] : []),
    );
    cell.classList.toggle('is-stamped', stars > 0);
    cell.classList.toggle('is-today', day === recent.at(-1));
    cell.setAttribute('aria-label', copy.day(dayLabel(day), stars));
    return cell;
  });
  openSheet(root, {
    title: copy.modes.daily,
    content: [
      el('p', '', copy.daysStamped(Object.keys(days).length)),
      el('ol', 'calendar', ...cells),
      el('p', 'soft', copy.calendarNote),
    ],
    actions: [{ label: copy.back, onClick: () => openModes(screens) }],
    onDismiss: () => openModes(screens),
  });
}

/** Sổ Tay Khối: the cards, what a chosen one says, and the badges. */
export function openNotebook(screens: Screens): void {
  const { copy, root, locale } = screens;
  const save = screens.save();
  const detail = el('p', 'card-detail', copy.notebookHint);
  detail.setAttribute('role', 'status');
  const cards = CARDS.map((card) => {
    const met = save.cards[card.exp];
    const label = blockLabel(card.exp);
    const face = met ? miniBlock(card.exp, screens.theme(), save.palette) : el('span', 'mini is-locked', label);
    const element = el('button', 'card', face, ...(met ? [el('span', '', card[locale].name)] : []));
    element.type = 'button';
    element.setAttribute('aria-label', met ? `${label}, ${card[locale].name}` : copy.cardLocked(label));
    element.addEventListener('click', () => {
      detail.textContent = met
        ? `${card[locale].name}. ${card[locale].fact}. ${copy.cardFacts(dayLabel(met[0]), met[1])}`
        : copy.cardLocked(label);
    });
    return element;
  });
  const badges = BADGES.map((badge) => {
    const earned = save.badges.includes(badge.id);
    const item = el(
      'li',
      earned ? 'badge is-earned' : 'badge',
      icon('star'),
      el('span', '', el('strong', '', badge[locale].title), ` ${badge[locale].how}`),
      ...(earned ? [el('span', 'badge-mark', copy.badgeEarned)] : []),
    );
    return item;
  });
  openSheet(root, {
    title: `${copy.notebook} ${Object.keys(save.cards).length}/${CARDS.length}`,
    content: [
      detail,
      el('div', 'cards', ...cards),
      el('h3', '', `${copy.badges} ${save.badges.length}/${BADGES.length}`),
      el('ul', 'badges', ...badges),
    ],
    actions: [{ label: copy.back, onClick: screens.back }],
    onDismiss: screens.back,
  });
}

// How the figures of a finished game look (hud/charts.ts), within whatever box they are given: columns of one axis with
// a legend that names each colour and its total, and a line about a player.
import type { Chart } from './charts.ts';
import { told } from './figures.ts';
import { colourOf } from './figures-paint.ts';
import type { Icon } from './icons.ts';
import type { Lent } from './paint.ts';
import { type Box, broken, FONTS, type WidthOf } from './where.ts';

/** Above the columns the title and one number, below them the waves. */
const [TITLE, OVER, UNDER] = [18, 15, 20] as const;
/** A line of the legend, where there is room for it. */
const LINE = 22;
const GAP = 14;
/** A column at its widest, and with its share of land at its narrowest; its round end; what is free between two parts. */
const COLUMN = { most: 24, least: 5, round: 4, between: 2 } as const;
/** Two numbers beside each other on an axis need so much. */
const APART = { x: 6, y: 13 } as const;

/** Where the parts of a chart stand in its box. Pure, so that a test asks it about every box. */
export function planOf(chart: Chart, { x, y, w, h }: Box, widthOf: WidthOf) {
  const { columns, kinds, top, every } = chart;
  const widest = (list: readonly string[], font: { size: number; isBold?: boolean }) =>
    Math.max(...list.map((text) => widthOf(text, font)));
  const names = widest(
    kinds.map(({ name }) => name),
    FONTS.about,
  );
  const counts = widest(
    kinds.map(({ count }) => count),
    FONTS.value,
  );
  const ticks = Array.from({ length: Math.round(top / every) + 1 }, (_, i) => i * every);
  const from = Math.max(widest(ticks.map(told), FONTS.about), widthOf(chart.wave, FONTS.about)) + 7;
  const slotBeside = (legend: number) => (w - from - legend - GAP) / columns.length;
  // Of many waves on a small glass the columns need the room more than the sums do: those are still read aloud.
  const [whole, brief] = [16 + names + 10 + counts, 16 + names];
  const isBrief = slotBeside(whole) < COLUMN.least;
  const legendWide = isBrief ? brief : whole;
  const slot = slotBeside(legendWide);
  const plot = { x: x + from, y: y + TITLE + OVER, w: slot * columns.length, h: h - TITLE - OVER - UNDER };
  const wide = Math.max(1.5, Math.min(COLUMN.most, slot - Math.max(COLUMN.between, slot * 0.3)));
  const each = Math.min(LINE, (h - TITLE - 4) / kinds.length);
  const least = widthOf(String(columns.length), FONTS.about) + APART.x;
  // The numbers of the waves: all of them, or each second, fifth or tenth.
  const step = [1, 2, 5, 10, 20].find((n) => n * slot >= least) ?? columns.length;
  const isTight = plot.h / (ticks.length - 1) < APART.y;
  // The one number on a column, over it and within the plot.
  const highest = columns[chart.best - 1];
  const sum = told(highest?.all ?? 0);
  const half = widthOf(sum, FONTS.value) / 2;
  const over = plot.x + (chart.best - 0.5) * slot;
  const label = {
    text: sum,
    x: Math.min(Math.max(over, plot.x + half), plot.x + plot.w - half),
    y: plot.y + plot.h * (1 - (highest?.all ?? 0) / top) - 9,
    half,
  };
  return {
    plot,
    label,
    ticks: ticks.map((value) => ({
      value,
      y: plot.y + plot.h * (1 - value / top),
      isTold: !isTight || value === 0 || value === top,
    })),
    columns: columns.map((column, i) => ({
      ...column,
      x: plot.x + (i + 0.5) * slot,
      isTold: column.wave % step === 0,
    })),
    wide,
    legend: { x: x + w - legendWide, y: y + TITLE + 4, w: legendWide, each, isBrief },
  };
}

export const drawChart =
  (chart: Chart): Lent =>
  ({ brush, skin, plateIn }, { box }) => {
    const { ink } = skin.stuffs.plate;
    const { plot, label, ticks, columns, wide, legend } = planOf(chart, box, brush.widthOf);
    const foot = plot.y + plot.h;
    brush.text(chart.title, box.x, box.y + TITLE / 2, FONTS.about, skin.soft);
    for (const { value, y, isTold } of ticks) {
      const line = (from: number, to: number) =>
        brush.shape(plateIn({ x: from, y: y - 0.5, w: to - from, h: 1 }, 0), {
          face: value === 0 ? skin.soft : skin.track,
        });
      // No line runs through the number.
      const isCut = Math.abs(y - label.y) < 9;
      line(plot.x, isCut ? Math.max(plot.x, label.x - label.half - 4) : plot.x + plot.w);
      if (isCut) line(Math.min(plot.x + plot.w, label.x + label.half + 4), plot.x + plot.w);
      if (isTold) brush.text(told(value), plot.x - 7, y, FONTS.about, skin.soft, 'right');
    }
    brush.text(chart.wave, plot.x - 7, foot + 13, FONTS.about, skin.soft, 'right');
    for (const { wave, parts, x, isTold } of columns) {
      let low = foot;
      parts.forEach(({ kind, count }, i) => {
        const high = (count / chart.top) * plot.h;
        const isLast = i === parts.length - 1;
        // What did something is seen, and what is free between two parts is taken from the lower one.
        const seen = Math.max(1, isLast ? high : high - Math.min(COLUMN.between, high / 2));
        const fill = { face: colourOf(kind, skin) };
        const part = { x: x - wide / 2, y: low - seen, w: wide, h: seen };
        const round = isLast ? Math.min(COLUMN.round, wide / 2, seen / 2) : 0;
        brush.shape(plateIn(part, round), fill);
        // Round only at its end: what stands on the ground or on another part is straight there.
        if (round > 0) brush.shape(plateIn({ ...part, y: part.y + round, h: seen - round }, 0), fill);
        low -= high;
      });
      if (isTold) brush.text(String(wave), x, foot + 13, FONTS.about, skin.soft, 'center');
    }
    brush.text(label.text, label.x, label.y, FONTS.value, ink, 'center');
    // From the upper end down as the parts of a column are.
    chart.kinds.toReversed().forEach(({ kind, name, count }, i) => {
      const y = legend.y + (i + 0.5) * legend.each;
      brush.shape(plateIn({ x: legend.x, y: y - 5, w: 10, h: 10 }, 3), { face: colourOf(kind, skin) });
      brush.text(name, legend.x + 16, y, FONTS.about, skin.soft);
      if (!legend.isBrief) brush.text(count, legend.x + legend.w, y, FONTS.value, ink, 'right');
    });
  };

export interface Good {
  readonly icon: Icon;
  readonly text: string;
}
export const drawGood =
  ({ icon, text }: Good): Lent =>
  ({ brush, skin }, { box }) => {
    const [left, middle] = [box.x + 28, box.y + box.h / 2];
    const lines = broken(text, box.w - 28, FONTS.value, brush.widthOf);
    brush.icon(icon, box.x + 11, middle, 20, skin.gold);
    lines.forEach((line, i) => {
      brush.text(line, left, middle + (i - (lines.length - 1) / 2) * 18, FONTS.value, skin.stuffs.plate.ink);
    });
  };

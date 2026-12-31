// What stands on the screen, as text, and what of it changed (packet dev-form, V6). A tap that seems to do nothing has
// often been answered in words: "Chạm lần nữa để xây".

/** The outline is YAML: words with a colon in them stand in quotes. */
const unquoted = (words: string): string => {
  if (/^".*"$/.test(words)) return JSON.parse(words) as string;
  return /^'.*'$/.test(words) ? words.slice(1, -1).replaceAll("''", "'") : words;
};

/** Turns Playwright's outline of a page into lines, and leaves out what only holds other things. */
export function linesOf(outline: string): string[] {
  return outline
    .split('\n')
    .map((line) => unquoted(line.trim().replace(/^- /, '').replace(/:$/, '')))
    .filter((line) => line !== '' && !line.startsWith('/') && !/^[a-z]+( \[[^\]]*\])*$/.test(line))
    .map((line) => {
      const [, role = '', words = line] = /^(text|paragraph|generic|status|alert): (.*)$/.exec(line) ?? [];
      return /^(status|alert)$/.test(role) ? `${role}: ${unquoted(words)}` : unquoted(words);
    });
}

/** Beyond this the whole screen changed, and one looks at it instead. */
const MOST = 24;

/** What went (`-`) and what came (`+`), in the order of the screen. The same words twice are two. */
export function changesOf(before: readonly string[], after: readonly string[]): string[] {
  const without = (lines: readonly string[], others: readonly string[]) => {
    const left = [...others];
    return lines.filter((line) => {
      const at = left.indexOf(line);
      if (at >= 0) left.splice(at, 1);
      return at < 0;
    });
  };
  const changes = [
    ...without(before, after).map((line) => `- ${line}`),
    ...without(after, before).map((line) => `+ ${line}`),
  ];
  if (changes.length === 0) return ['no word on the screen changed'];
  const more = changes.length - MOST;
  return more > 0 ? [...changes.slice(0, MOST), `and ${more} more lines: see`] : changes;
}

// What went wrong in the page between two calls (packet dev-form, V6): what it threw, what it wrote to the console as an
// error, which is where Chromium also says what the Content Security Policy refused, and what did not come.

/** What the hub asks for and need not get: a game it has no save of yet (save sync §3). */
const NO_SAVE = /^404 GET \S+\/api\/saves\//;
/** Chromium says it of every request that failed, without its address; the request itself is told of beside. */
const SAID_TWICE = /^Failed to load resource:/;
/** Of its own drawing, and nobody's fault. */
const DRAWING = /GPU stall due to ReadPixels/;

export interface Place {
  readonly url: string;
  readonly line: number;
  readonly column: number;
}

/** Where in a file of ours it happened: the first such place of a trace. */
export function placeIn(trace: string): Place | undefined {
  const [, url, line, column] = /\bat (?:.*\()?(http[^\s()]+):(\d+):(\d+)\)?/.exec(trace) ?? [];
  return url ? { url, line: Number(line), column: Number(column) } : undefined;
}

/** To each side of the place. A build made small has one line, and a long one. */
const AROUND = 70;

/** The code at that place, to look for in the sources: what is served is built, and its line numbers are its own. */
export function codeAt(file: string, { line, column }: Place): string | undefined {
  const code = file.split('\n')[line - 1];
  return code?.slice(Math.max(0, column - 1 - AROUND), column - 1 + AROUND).trim() || undefined;
}

export class Trouble {
  private noted: string[] = [];

  note(line: string): void {
    if (![NO_SAVE, SAID_TWICE, DRAWING].some((nothing) => nothing.test(line))) this.noted.push(line);
  }

  /** What there was since the last time, each once. `read`: gives a served file. */
  async take(read: (url: string) => Promise<string>): Promise<string[]> {
    const counts = new Map<string, number>();
    for (const line of this.noted) counts.set(line, (counts.get(line) ?? 0) + 1);
    this.noted = [];
    return Promise.all(
      [...counts].map(async ([line, count]) => {
        const place = placeIn(line);
        const code = place && codeAt(await read(place.url).catch(() => ''), place);
        // The same fault on every picture is one fault.
        return `${count > 1 ? `${count} times: ` : ''}${line}${code ? `\nthe code there: ${code}` : ''}`;
      }),
    );
  }
}

// Reads what came from outside, a level's file or a sketch, without ever throwing: a wrong value is reported by its path,
// and a harmless one stands in for it.
export type Raw = Record<string, unknown>;
export const isRecord = (value: unknown): value is Raw =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** Takes values out one by one and reports the path of each that is missing, of another kind or out of its range. */
export function reader(report: (path: string) => void) {
  const wrong = (path: string) => void report(path);
  return {
    wrong,
    /** The record at a path, with these names and no others. */
    record(value: unknown, path: string, names: readonly string[], also: readonly string[] = []): Raw {
      if (!isRecord(value)) {
        wrong(path);
        return {};
      }
      const dot = path ? `${path}.` : '';
      for (const name of Object.keys(value)) {
        if (!names.includes(name) && !also.includes(name)) wrong(`${dot}${name}`);
      }
      return value;
    },
    whole(value: unknown, path: string, least: number, most: number): number {
      if (Number.isSafeInteger(value) && (value as number) >= least && (value as number) <= most)
        return value as number;
      wrong(path);
      return least;
    },
    list(value: unknown, path: string, most: number): readonly unknown[] {
      // A copy, so that a hole in it reads as a value that is missing.
      if (Array.isArray(value) && value.length > 0 && value.length <= most) return Array.from(value as unknown[]);
      wrong(path);
      return [];
    },
    text(value: unknown, path: string, form: RegExp): string {
      if (typeof value === 'string' && form.test(value)) return value;
      wrong(path);
      return '';
    },
    oneOf<T extends string | number | boolean>(value: unknown, path: string, names: readonly T[]): T {
      const found = names.find((name) => name === value);
      if (found === undefined) wrong(path);
      return found ?? (names[0] as T);
    },
  };
}
export type Reader = ReturnType<typeof reader>;

// What a player can set, in one list: the HUD shows it, the store keeps it, and whoever is concerned asks for a
// value by its name. A new setting is a line here, its words in ui/copy.ts, and one place that asks. Only what does
// something is in the list. None of it ever reaches the rules: a preference never changes how a game turns out.

export interface Setting {
  readonly options: readonly [string, string, ...string[]];
  /** What holds when nothing was chosen; one of the options. */
  readonly base: string;
  /** Kept once for touch and once for mouse: saves travel between a weak phone and a strong computer. */
  readonly byDevice?: true;
}

export const SETTINGS = {
  /** The three palettes of the HUD (client/hud/skins.ts). */
  palette: { options: ['milk', 'night', 'candy'], base: 'milk' },
  /** How large the HUD and the land's cells are, against what the glass asks for (client/hud/where.ts). */
  size: { options: ['small', 'auto', 'large'], base: 'auto', byDevice: true },
  /** Where the buttons of a chosen cell stand (client/hud/near.ts). */
  where: { options: ['updown', 'below', 'ring', 'dock'], base: 'updown' },
  /** `two`: the first touch shows what it will be, the second does it. Selling always takes two. */
  touches: { options: ['two', 'one'], base: 'two' },
  /** What a tower's card says: how many it is good for here, its plain numbers, or one sentence. */
  says: { options: ['worth', 'numbers', 'line'], base: 'worth' },
  /** Time runs slower while a cell is chosen during a wave. */
  reading: { options: ['slow', 'same'], base: 'slow' },
  /** How loud the music is behind the game: none until a player asks for it (owner, 2026-12-30). The hub's switch turns it off with all other sound. */
  music: { options: ['off', 'quiet', 'medium', 'loud'], base: 'off', byDevice: true },
  picture: { options: ['fine', 'simple'], base: 'fine', byDevice: true },
  /** The damage over an enemy: every blow, added up for a moment, or only the one that fells (Q-056). */
  numbers: { options: ['sum', 'each', 'falls', 'off'], base: 'sum', byDevice: true },
  /** The damage of one's towers: a small figure while a wave runs, the list of them, only a line after each wave, or none. */
  meter: { options: ['small', 'open', 'after', 'off'], base: 'small' },
} as const satisfies Readonly<Record<string, Setting>>;

export type SettingId = keyof typeof SETTINGS;
export type ValueOf<Id extends SettingId> = (typeof SETTINGS)[Id]['options'][number];

export const SETTING_IDS = Object.keys(SETTINGS) as SettingId[];

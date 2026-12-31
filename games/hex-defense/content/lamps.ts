// The lamps of an island, in the order in which they stand and light. The save, the sea and the HUD all read them here.

/** The keep was held; and no life was lost. The third, for the hardest strength, comes with the strengths. */
export const LAMPS = ['held', 'whole'] as const;
export type Lamp = (typeof LAMPS)[number];

// What nobody needs for the first picture, in one file that is asked for once it stands: the settings, the islands, the
// end of a level, the coming wave in full, the lesson, what a tower is worth, its last forms, and the small map.
import { journeyFaces } from './hud/journey-paint.ts';
import { PLACE_JOURNEY } from './hud/journey-where.ts';
import type { Kit, LateFaces } from './hud/paint.ts';
import { settingsFaces } from './hud/settings-paint.ts';
import { PLACE_SETTINGS } from './hud/settings-where.ts';

export { createTrials } from '../rules/trial.ts';
export { moreAt, openSheet } from './hud/choices.ts';
export { rule, rulesRow, ruling } from './hud/rules.ts';
export { nextOf, settings } from './hud/screens.ts';
export { ended, sailing, scouted, taught } from './screens.ts';
export { FORMS_WORDS } from './ui/forms-words.ts';
export { RULES_WORDS } from './ui/rules-words.ts';
export { createSmallMap } from './ui/smallmap.ts';
export { createVoyage } from './voyage.ts';

/** What the HUD learns of it: where these things stand, and how they look. */
export const PLACES = [PLACE_SETTINGS, PLACE_JOURNEY];
export const lateFaces = (kit: Kit): LateFaces => ({ ...settingsFaces(kit), ...journeyFaces(kit) });

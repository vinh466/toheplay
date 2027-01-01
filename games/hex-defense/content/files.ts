// Generated from order.json by `pnpm --filter @toheplay/game-hex-defense run list`. Do not edit it.

import level_duong_tach from './levels/duong-tach.json' with { type: 'json' };
import level_first from './levels/first.json' with { type: 'json' };
import level_ho_giua_lang from './levels/ho-giua-lang.json' with { type: 'json' };
import level_mong_ngua from './levels/mong-ngua.json' with { type: 'json' };
import level_nga_ba from './levels/nga-ba.json' with { type: 'json' };

/** The files of the levels built into the game, in the order they are played. */
export const FILES = [level_first, level_ho_giua_lang, level_nga_ba, level_mong_ngua, level_duong_tach];

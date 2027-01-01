// The game's entry. The shell does all that is not the game: the hub, the menu, pause, sound, saves, the card at the end.
import { startGame } from '@toheplay/game-ui/shell';
import '@toheplay/game-ui/soft.css';
import './style.css';
import manifest from '../game.json' with { type: 'json' };
import { play } from './play.ts';
import { HOW } from './words.ts';

startGame({ manifest, how: HOW, play });

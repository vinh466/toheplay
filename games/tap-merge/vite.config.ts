// Builds Chạm Ghép into dist/, as every game is built (packages/game-kit/src/vite.ts).
import { gameBuild } from '@toheplay/game-kit/vite';

export default gameBuild({ at: import.meta.url });

// hello has the hub's bar above it, so it needs nothing more. The build that holds the whole screen puts
// variants/whole/screen.ts in this file's place (vite.config.ts).
import type { Session } from '@toheplay/game-sdk';

export function holdScreen(_session: Session): void {}

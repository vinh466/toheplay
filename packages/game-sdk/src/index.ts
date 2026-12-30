// The SDK a game imports: connect to the hub, then save and hear pause and resume. It depends only on
// @toheplay/contract (and zod/mini through it). Spec: docs/architecture/contracts/game-contract.md.
export type { GameManifestInput, Insets, JsonValue, Locale, Orientation, Screen, Theme } from '@toheplay/contract';
export { type ConnectOptions, connect, HELLO_INTERVAL_MS, type Session, type Settings } from './connect.ts';
export { GameSdkError, type GameSdkErrorCode } from './errors.ts';
export { browserPort, hubOriginFromHash, type Port, type PortWindow } from './port.ts';
export {
  registerWorker,
  WORKER_FILE,
  type WorkerLocation,
  type WorkerNavigator,
  type WorkerRegistration,
  workerLocation,
} from './register-worker.ts';

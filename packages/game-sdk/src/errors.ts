import type { SaveErrorCode } from '@toheplay/contract';

/** Why a call to the SDK failed. Spec: docs/architecture/contracts/game-contract.md §7. */
export type GameSdkErrorCode = SaveErrorCode | 'handshake-timeout' | 'no-hub';

export class GameSdkError extends Error {
  readonly code: GameSdkErrorCode;

  constructor(code: GameSdkErrorCode, message: string) {
    super(message);
    this.name = 'GameSdkError';
    this.code = code;
  }
}

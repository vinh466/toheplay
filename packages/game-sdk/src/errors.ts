import type { SaveErrorCode } from '@toheplay/contract';

/**
 * Why a call to the SDK failed. `save-failed` stands for an error code from a newer hub that this SDK does not know.
 * Spec: docs/architecture/contracts/game-contract.md §7.
 */
export type GameSdkErrorCode = SaveErrorCode | 'save-failed' | 'handshake-timeout' | 'no-hub';

export class GameSdkError extends Error {
  readonly code: GameSdkErrorCode;

  constructor(code: GameSdkErrorCode, message: string) {
    super(message);
    this.name = 'GameSdkError';
    this.code = code;
  }
}

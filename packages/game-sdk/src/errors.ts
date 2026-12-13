import type { SaveErrorCode } from '@toheplay/contract';

/**
 * Why a call to the SDK failed. `save-failed` stands for an error code from a newer hub that this SDK does not know;
 * `save-timeout`, `handshake-timeout` and `no-hub` come from the SDK itself, never from the hub.
 * Spec: docs/architecture/contracts/game-contract.md §7.
 */
export type GameSdkErrorCode = SaveErrorCode | 'save-failed' | 'save-timeout' | 'handshake-timeout' | 'no-hub';

export class GameSdkError extends Error {
  readonly code: GameSdkErrorCode;

  constructor(code: GameSdkErrorCode, message: string) {
    super(message);
    this.name = 'GameSdkError';
    this.code = code;
  }
}

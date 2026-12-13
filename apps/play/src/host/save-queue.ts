// Saves of one session, written one at a time (packet K5a, H11; the K4 log's L7, flood control). While one is being
// written, a newer save replaces any that waits; each replaced save is answered with the outcome of the save that
// replaced it, once that one is stored. So a game that saves in a tight loop causes at most two writes in flight.
import type { JsonValue } from '@toheplay/contract';

export interface QueuedSave {
  readonly requestId: string;
  readonly data: JsonValue;
}

export class SaveQueue {
  private writing = false;
  private waiting: { save: QueuedSave; replaced: string[] } | undefined;
  private idle: (() => void)[] = [];
  private readonly write: (data: JsonValue) => Promise<void>;
  private readonly answer: (requestId: string, ok: boolean) => void;

  /**
   * @param write stores one save; resolves when it is stored, rejects when it could not be.
   * @param answer answers one save: `ok` when it, or a newer save that replaced it, is stored.
   */
  constructor(write: (data: JsonValue) => Promise<void>, answer: (requestId: string, ok: boolean) => void) {
    this.write = write;
    this.answer = answer;
  }

  push(save: QueuedSave): void {
    if (!this.writing) {
      void this.run(save, []);
      return;
    }
    this.waiting = this.waiting
      ? { save, replaced: [...this.waiting.replaced, this.waiting.save.requestId] }
      : { save, replaced: [] };
  }

  /** Resolves once nothing is being written or waits. */
  drained(): Promise<void> {
    if (!this.writing) return Promise.resolve();
    return new Promise((resolve) => this.idle.push(resolve));
  }

  private async run(save: QueuedSave, replaced: string[]): Promise<void> {
    this.writing = true;
    let current: { save: QueuedSave; replaced: string[] } | undefined = { save, replaced };
    while (current) {
      const ok = await this.write(current.save.data).then(
        () => true,
        () => false,
      );
      for (const requestId of current.replaced) this.answer(requestId, ok);
      this.answer(current.save.requestId, ok);
      current = this.waiting;
      this.waiting = undefined;
    }
    this.writing = false;
    for (const resolve of this.idle.splice(0)) resolve();
  }
}

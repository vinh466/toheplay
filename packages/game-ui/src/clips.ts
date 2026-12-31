// Recorded sounds as they lie in memory: fetched once, decoded once. One that does not come is silence, and is asked for
// again only after a while, so a game without a network does not ask at every shot, or once the network is back.

/** Where a file is: what `new URL('./shot.mp3', import.meta.url)` gives, or a path. */
export type ClipFile = URL | string;

const AGAIN_MS = 60_000;

export interface Clips {
  /** What is there already. */
  get(file: ClipFile): AudioBuffer | undefined;
  /** Never fails: nothing when it does not come. */
  ask(audio: BaseAudioContext, file: ClipFile): Promise<AudioBuffer | undefined>;
  /** Gives back its memory: a minute of music takes about ten megabytes. */
  forget(file: ClipFile): void;
}

/** `page`: tells when the network is back. */
export function createClips(page?: Pick<Window, 'addEventListener'>, now = () => performance.now()): Clips {
  const ready = new Map<string, AudioBuffer>();
  const coming = new Map<string, Promise<AudioBuffer | undefined>>();
  const failed = new Map<string, number>();
  page?.addEventListener('online', () => failed.clear());

  async function fetched(audio: BaseAudioContext, file: string): Promise<AudioBuffer | undefined> {
    try {
      const answer = await fetch(file);
      if (!answer.ok) throw new Error(`${answer.status}`);
      const clip = await audio.decodeAudioData(await answer.arrayBuffer());
      // Forgotten meanwhile: whoever waits for it gets it, and nobody keeps it.
      if (coming.has(file)) ready.set(file, clip);
      return clip;
    } catch (error) {
      failed.set(file, now());
      console.warn('A sound did not load:', error);
      return undefined;
    } finally {
      coming.delete(file);
    }
  }

  return {
    get: (file) => ready.get(String(file)),
    async ask(audio, file) {
      const name = String(file);
      const known = ready.get(name) ?? coming.get(name);
      if (known) return known;
      if (now() - (failed.get(name) ?? Number.NEGATIVE_INFINITY) < AGAIN_MS) return undefined;
      const clip = fetched(audio, name);
      coming.set(name, clip);
      return clip;
    },
    forget(file) {
      ready.delete(String(file));
      coming.delete(String(file));
    },
  };
}

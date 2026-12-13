// The E2E build's test hook, `window.__toheTest` (packet K5a, H16): reads and writes through the app's own Dexie, so
// `liveQuery` sees the writes as it sees a pull. Only the E2E build imports this module (`__TOHE_E2E__`).
import type { JsonValue } from '@toheplay/contract';
import { deviceStore } from './store/device.ts';

async function profileId(): Promise<string> {
  const profile = await deviceStore().profile();
  if (!profile) throw new Error('the device holds no profile yet');
  return profile.id;
}

const hook = {
  profile: () => deviceStore().profile(),
  async record(gameId: string) {
    return deviceStore().record(await profileId(), gameId);
  },
  async setAside(gameId: string) {
    return deviceStore().setAsideSaves(await profileId(), gameId);
  },
  /** Replaces the record's data and raises its version, as a pull does (save sync §7, rule 9). */
  async replaceRecord(gameId: string, data: JsonValue) {
    const id = await profileId();
    const { db } = deviceStore();
    await db.transaction('rw', db.records, async () => {
      const current = await db.records.get([id, gameId]);
      await db.records.put({
        profileId: id,
        gameId,
        data,
        base: (current?.base ?? 0) + 1,
        unpushed: 0,
        version: (current?.version ?? 0) + 1,
        bytes: JSON.stringify(data).length,
        updatedAt: Date.now(),
      });
    });
  },
};

Object.assign(window, { __toheTest: hook });

// The device store the app uses: Dexie, opened once per page.
import { DexieStore } from './dexie.ts';

let store: DexieStore | undefined;

export function deviceStore(): DexieStore {
  store ??= new DexieStore();
  return store;
}

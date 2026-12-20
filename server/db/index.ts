import { createMemoryDataStore } from './memoryStore';
import { createSqliteDataStore } from './sqliteStore';
import type { DataStore } from './types';

export * from './types';
export { createMemoryDataStore } from './memoryStore';
export { createSqliteDataStore } from './sqliteStore';

export interface DataStoreOptions {
  driver?: string;
  sqlitePath?: string;
}

export function createDataStore(options?: DataStoreOptions): DataStore {
  const driver = (options?.driver ?? process.env.DB_DRIVER ?? 'sqlite').trim().toLowerCase();
  if (driver === 'memory') {
    return createMemoryDataStore();
  }
  const sqlitePath = options?.sqlitePath ?? process.env.SQLITE_PATH ?? './data/spiel.db';
  return createSqliteDataStore(sqlitePath);
}

let sharedStore: DataStore | null = null;

export function getDataStore(): DataStore {
  if (!sharedStore) {
    sharedStore = createDataStore();
  }
  return sharedStore;
}

export function resetSharedDataStore(): void {
  if (sharedStore) {
    sharedStore.close();
    sharedStore = null;
  }
}

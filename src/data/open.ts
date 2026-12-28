import { randomUUID } from 'expo-crypto';
import { openDatabaseAsync } from 'expo-sqlite';

import { migrate } from './schema';
import { Store } from './store';

let opening: Promise<Store> | null = null;

/** Opens the database on the phone once and shares it with every screen. */
export function openStore(): Promise<Store> {
  opening ??= (async () => {
    const db = await openDatabaseAsync('expenses.db');
    await migrate(db);
    return new Store(db, randomUUID);
  })().catch((error) => {
    opening = null;
    throw error;
  });
  return opening;
}

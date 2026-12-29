import { DatabaseSync } from 'node:sqlite';

import type { Db } from '../src/data/db';
import { migrate } from '../src/data/schema';
import { Store } from '../src/data/store';
import type { Account, Entry } from '../src/rules/types';

export const rs = (rupees: number) => Math.round(rupees * 100);

export function memoryDb(): Db {
  const db = new DatabaseSync(':memory:');
  return {
    execAsync: async (sql) => db.exec(sql),
    runAsync: async (sql, params) => db.prepare(sql).run(...params),
    getAllAsync: async <T>(sql: string, params: (string | number | null)[]) => db.prepare(sql).all(...params) as T[],
    getFirstAsync: async <T>(sql: string, params: (string | number | null)[]) => (db.prepare(sql).get(...params) as T) ?? null,
    withTransactionAsync: async (task) => {
      db.exec('BEGIN');
      try {
        await task();
        db.exec('COMMIT');
      } catch (error) {
        db.exec('ROLLBACK');
        throw error;
      }
    },
  };
}

export async function newStore() {
  const db = memoryDb();
  await migrate(db);
  let id = 0;
  let clock = 1000;
  return { db, store: new Store(db, () => `id${++id}`, () => ++clock) };
}

export const wallet: Account = { id: 'w', name: 'Wallet', kind: 'cash', color: 'green', isSavings: false, opening: 0, openedOn: null, checkedOn: null };
export const icici: Account = { ...wallet, id: 'i', name: 'ICICI', kind: 'bank' };
export const idfc: Account = { ...icici, id: 's', name: 'IDFC FIRST', isSavings: true };

let n = 0;
const base = { toAccountId: null, categoryId: null, label: null, name: '', source: 'manual' as const, billId: null, importRef: null };
export const spend = (day: string, rupees: number, categoryId = 'food', extra: Partial<Entry> = {}): Entry => ({ ...base, id: `e${++n}`, type: 'spend', amount: rs(rupees), day, accountId: 'w', categoryId, label: 'need', ...extra });
export const income = (day: string, rupees: number, extra: Partial<Entry> = {}): Entry => ({ ...base, id: `e${++n}`, type: 'income', amount: rs(rupees), day, accountId: 'i', ...extra });
export const transfer = (day: string, rupees: number, from: string, to: string): Entry => ({ ...base, id: `e${++n}`, type: 'transfer', amount: rs(rupees), day, accountId: from, toAccountId: to });

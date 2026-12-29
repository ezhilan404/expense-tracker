import type { Db } from './db';

/**
 * One step per version. Never edit a step that has shipped: add a new one at the end,
 * so updating the app keeps the data already on the phone.
 *
 * Every row has a unique id, updated_at and deleted_at. Version 1 works without sync,
 * but version 2 needs them to sync with a laptop.
 */
export const MIGRATIONS: string[] = [
  `
  CREATE TABLE accounts (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    kind TEXT NOT NULL CHECK (kind IN ('cash', 'bank')),
    color TEXT NOT NULL,
    is_savings INTEGER NOT NULL DEFAULT 0,
    opening INTEGER NOT NULL,
    checked_on TEXT,
    position INTEGER NOT NULL,
    updated_at INTEGER NOT NULL,
    deleted_at INTEGER
  );
  CREATE TABLE categories (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    icon TEXT NOT NULL,
    label TEXT NOT NULL CHECK (label IN ('need', 'want', 'savings')),
    is_fixed INTEGER NOT NULL DEFAULT 0,
    position INTEGER NOT NULL,
    updated_at INTEGER NOT NULL,
    deleted_at INTEGER
  );
  CREATE TABLE entries (
    id TEXT PRIMARY KEY,
    type TEXT NOT NULL CHECK (type IN ('spend', 'income', 'transfer')),
    amount INTEGER NOT NULL CHECK (amount > 0),
    day TEXT NOT NULL CHECK (day GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
    account_id TEXT NOT NULL REFERENCES accounts (id),
    to_account_id TEXT REFERENCES accounts (id),
    category_id TEXT REFERENCES categories (id),
    label TEXT CHECK (label IN ('need', 'want', 'savings')),
    name TEXT NOT NULL DEFAULT '',
    source TEXT NOT NULL DEFAULT 'manual' CHECK (source IN ('manual', 'import', 'fix')),
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL,
    deleted_at INTEGER,
    CHECK ((type = 'transfer') = (to_account_id IS NOT NULL)),
    CHECK (to_account_id IS NULL OR to_account_id <> account_id),
    CHECK ((type = 'spend') = (category_id IS NOT NULL)),
    CHECK ((type = 'spend') = (label IS NOT NULL))
  );
  CREATE INDEX entries_by_day ON entries (day DESC, created_at DESC) WHERE deleted_at IS NULL;
  CREATE TABLE settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL,
    updated_at INTEGER NOT NULL
  );
  `,
  `
  CREATE TABLE bills (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    amount INTEGER NOT NULL CHECK (amount > 0),
    amount_changes INTEGER NOT NULL DEFAULT 0,
    category_id TEXT NOT NULL REFERENCES categories (id),
    account_id TEXT NOT NULL REFERENCES accounts (id),
    every TEXT NOT NULL CHECK (every IN ('month', '28', '84', 'year')),
    due TEXT NOT NULL CHECK (due GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
    anchor INTEGER NOT NULL CHECK (anchor BETWEEN 1 AND 31),
    updated_at INTEGER NOT NULL,
    deleted_at INTEGER
  );
  ALTER TABLE entries ADD COLUMN bill_id TEXT REFERENCES bills (id);
  ALTER TABLE entries ADD COLUMN bill_due TEXT;
  `,
  // Setting values are JSON, so the day is stored with quotes around it.
  `
  ALTER TABLE accounts ADD COLUMN opened_on TEXT;
  UPDATE accounts SET opened_on = (SELECT trim(value, '"') FROM settings WHERE key = 'startedOn');
  `,
  // A friend paying back their share is a refund. SQLite can't change a CHECK, so the table is rebuilt.
  `
  CREATE TABLE new_entries (
    id TEXT PRIMARY KEY,
    type TEXT NOT NULL CHECK (type IN ('spend', 'refund', 'income', 'transfer')),
    amount INTEGER NOT NULL CHECK (amount > 0),
    day TEXT NOT NULL CHECK (day GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
    account_id TEXT NOT NULL REFERENCES accounts (id),
    to_account_id TEXT REFERENCES accounts (id),
    category_id TEXT REFERENCES categories (id),
    label TEXT CHECK (label IN ('need', 'want', 'savings')),
    name TEXT NOT NULL DEFAULT '',
    source TEXT NOT NULL DEFAULT 'manual' CHECK (source IN ('manual', 'import', 'fix')),
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL,
    deleted_at INTEGER,
    bill_id TEXT REFERENCES bills (id),
    bill_due TEXT,
    import_ref TEXT,
    import_id TEXT,
    CHECK ((type = 'transfer') = (to_account_id IS NOT NULL)),
    CHECK (to_account_id IS NULL OR to_account_id <> account_id),
    CHECK ((type IN ('spend', 'refund')) = (category_id IS NOT NULL)),
    CHECK ((type IN ('spend', 'refund')) = (label IS NOT NULL))
  );
  INSERT INTO new_entries (id, type, amount, day, account_id, to_account_id, category_id, label, name, source, created_at, updated_at, deleted_at, bill_id, bill_due)
    SELECT id, type, amount, day, account_id, to_account_id, category_id, label, name, source, created_at, updated_at, deleted_at, bill_id, bill_due FROM entries ORDER BY rowid;
  DROP TABLE entries;
  ALTER TABLE new_entries RENAME TO entries;
  CREATE INDEX entries_by_day ON entries (day DESC, created_at DESC) WHERE deleted_at IS NULL;
  CREATE TABLE payees (
    key TEXT PRIMARY KEY,
    choice TEXT NOT NULL,
    updated_at INTEGER NOT NULL
  );
  CREATE TABLE left_out (
    account_id TEXT NOT NULL REFERENCES accounts (id),
    ref TEXT NOT NULL,
    import_id TEXT NOT NULL,
    updated_at INTEGER NOT NULL,
    PRIMARY KEY (account_id, ref)
  );
  `,
];

export async function migrate(db: Db): Promise<void> {
  await db.execAsync('PRAGMA foreign_keys = ON');
  const row = await db.getFirstAsync<{ user_version: number }>('PRAGMA user_version', []);
  const current = row?.user_version ?? 0;
  if (current > MIGRATIONS.length) throw new Error('This data was saved by a newer version of the app. Please update the app.');
  for (let version = current; version < MIGRATIONS.length; version++) {
    await db.withTransactionAsync(async () => {
      await db.execAsync(MIGRATIONS[version]);
      await db.execAsync(`PRAGMA user_version = ${version + 1}`);
    });
  }
}

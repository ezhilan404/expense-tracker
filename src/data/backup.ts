/**
 * A backup is one readable JSON file with every row in the database. Restoring checks all of it
 * before touching anything on the phone.
 */
export const BACKUP_FORMAT = 4;

type Kind = 'text' | 'text?' | 'number' | 'number?';
export type Row = Record<string, string | number | null>;

/** The only columns that are saved and restored, so a changed file can't add anything else. */
export const TABLES = {
  accounts: { id: 'text', name: 'text', kind: 'text', color: 'text', is_savings: 'number', opening: 'number', checked_on: 'text?', position: 'number', updated_at: 'number', deleted_at: 'number?', opened_on: 'text?' },
  categories: { id: 'text', name: 'text', icon: 'text', label: 'text', is_fixed: 'number', position: 'number', updated_at: 'number', deleted_at: 'number?' },
  bills: {
    id: 'text', name: 'text', amount: 'number', amount_changes: 'number', category_id: 'text', account_id: 'text', every: 'text', due: 'text', anchor: 'number',
    updated_at: 'number', deleted_at: 'number?',
  },
  entries: {
    id: 'text', type: 'text', amount: 'number', day: 'text', account_id: 'text', to_account_id: 'text?', category_id: 'text?', label: 'text?',
    name: 'text', source: 'text', created_at: 'number', updated_at: 'number', deleted_at: 'number?', bill_id: 'text?', bill_due: 'text?', import_ref: 'text?', import_id: 'text?',
  },
  payees: { key: 'text', choice: 'text', updated_at: 'number' },
  left_out: { account_id: 'text', ref: 'text', import_id: 'text', updated_at: 'number' },
  settings: { key: 'text', value: 'text', updated_at: 'number' },
} satisfies Record<string, Record<string, Kind>>;

export type TableName = keyof typeof TABLES;
export type Backup = { app: 'expense-tracker'; format: number; madeOn: string } & Record<TableName, Row[]>;

export class BackupError extends Error {}

const fits = (value: unknown, kind: Kind) => {
  if (value === null) return kind.endsWith('?');
  return kind.startsWith('text') ? typeof value === 'string' : Number.isSafeInteger(value);
};

export function readBackup(text: string): Backup {
  let data: Partial<Backup> | null;
  try {
    data = JSON.parse(text);
  } catch {
    throw new BackupError('That isn’t a backup from this app.');
  }
  if (!data || typeof data !== 'object' || data.app !== 'expense-tracker' || typeof data.madeOn !== 'string' || !/^\d{4}-\d\d-\d\d$/.test(data.madeOn)) throw new BackupError('That isn’t a backup from this app.');
  if (typeof data.format !== 'number' || data.format > BACKUP_FORMAT) throw new BackupError('That backup is from a newer version of the app. Please update the app first.');
  const broken = new BackupError('That backup file is damaged, so nothing was changed.');

  const tables = {} as Record<TableName, Row[]>;
  for (const name of Object.keys(TABLES) as TableName[]) {
    // Bills were added in format 2, statement imports in format 4.
    const isNewer = (name === 'bills' && data.format < 2) || ((name === 'payees' || name === 'left_out') && data.format < 4);
    const rows = isNewer ? [] : data[name];
    if (!Array.isArray(rows)) throw broken;
    tables[name] = rows.map((row) => {
      if (!row || typeof row !== 'object') throw broken;
      return Object.fromEntries(
        Object.entries(TABLES[name]).map(([column, kind]) => {
          const value = row[column] ?? null;
          if (!fits(value, kind as Kind)) throw broken;
          return [column, value];
        }),
      );
    });
  }
  try {
    for (const row of tables.settings) JSON.parse(row.value as string);
    for (const row of tables.payees) JSON.parse(row.choice as string);
  } catch {
    throw broken;
  }
  const started = tables.settings.some((r) => r.key === 'startedOn' && r.value !== 'null');
  const hasWallet = tables.accounts.some((a) => a.kind === 'cash' && a.deleted_at === null);
  if (!started || !hasWallet || !tables.categories.length) throw broken;
  return { app: 'expense-tracker', format: data.format, madeOn: data.madeOn, ...tables };
}

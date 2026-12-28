import { balanceOf } from '../rules/balances';
import { DEFAULT_CATEGORIES, UNLOGGED } from '../rules/categories';
import type { Day, Range } from '../rules/dates';
import type { Paise } from '../rules/money';
import type { Account, Category, Entry, Label } from '../rules/types';
import { BACKUP_FORMAT, TABLES, type Backup, type Row, type TableName } from './backup';
import type { Db, Param } from './db';

export type Settings = {
  weeklyLimit: Paise;
  /** The day the app was set up. Null until first launch is finished. */
  startedOn: Day | null;
  /** Savings is whatever is left of 100. */
  needsTarget: number;
  wantsTarget: number;
  notifyCashLimit: boolean;
  notifyWeeklySummary: boolean;
  notifyUnusual: boolean;
  notifyEvening: boolean;
  notifyBackup: boolean;
  /** Whether this phone has shown its notification question yet. */
  askedToNotify: boolean;
  appLock: boolean;
  look: 'phone' | 'light' | 'dark';
  lastBackupOn: Day | null;
};

export const DEFAULT_SETTINGS: Settings = {
  weeklyLimit: 150_000,
  startedOn: null,
  needsTarget: 50,
  wantsTarget: 30,
  notifyCashLimit: true,
  notifyWeeklySummary: true,
  notifyUnusual: true,
  notifyEvening: false,
  notifyBackup: true,
  askedToNotify: false,
  appLock: false,
  look: 'phone',
  lastBackupOn: null,
};

export type NewSpend = { amount: Paise; day: Day; accountId: string; categoryId: string; label: Label; name?: string; source?: 'manual' | 'import' };
export type NewIncome = { amount: Paise; day: Day; accountId: string; name?: string; source?: 'manual' | 'import' };
export type NewTransfer = { amount: Paise; day: Day; fromId: string; toId: string; name?: string; source?: 'manual' | 'import' };
export type EntryFilter = { search?: string; categoryId?: string; accountKind?: 'cash' | 'bank'; label?: Label; range?: Range };

type AccountRow = { id: string; name: string; kind: Account['kind']; color: string; is_savings: number; opening: number; checked_on: string | null };
type CategoryRow = { id: string; name: string; icon: string; label: Label; is_fixed: number; position: number };
type EntryRow = {
  id: string; type: Entry['type']; amount: number; day: string; account_id: string; to_account_id: string | null;
  category_id: string | null; label: Label | null; name: string; source: Entry['source'];
};

const toAccount = (r: AccountRow): Account => ({ id: r.id, name: r.name, kind: r.kind, color: r.color, isSavings: !!r.is_savings, opening: r.opening, checkedOn: r.checked_on });
const toCategory = (r: CategoryRow): Category => ({ id: r.id, name: r.name, icon: r.icon, label: r.label, isFixed: !!r.is_fixed, position: r.position });
const toEntry = (r: EntryRow): Entry => ({
  id: r.id, type: r.type, amount: r.amount, day: r.day, accountId: r.account_id, toAccountId: r.to_account_id,
  categoryId: r.category_id, label: r.label, name: r.name, source: r.source,
});

/** The only code that touches the database. Screens call this and never write SQL. */
export class Store {
  private db: Db;
  private newId: () => string;
  private now: () => number;

  constructor(db: Db, newId: () => string, now: () => number = Date.now) {
    this.db = db;
    this.newId = newId;
    this.now = now;
  }

  // Settings

  async settings(): Promise<Settings> {
    const rows = await this.db.getAllAsync<{ key: string; value: string }>('SELECT key, value FROM settings', []);
    return { ...DEFAULT_SETTINGS, ...Object.fromEntries(rows.map((r) => [r.key, JSON.parse(r.value)])) };
  }

  async saveSettings(changes: Partial<Settings>): Promise<void> {
    await this.db.withTransactionAsync(() => this.writeSettings(changes));
  }

  private async writeSettings(changes: Partial<Settings>): Promise<void> {
    for (const [key, value] of Object.entries(changes)) {
      await this.db.runAsync(
        'INSERT INTO settings (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at',
        [key, JSON.stringify(value), this.now()],
      );
    }
  }

  // Backup

  async backup(today: Day): Promise<Backup> {
    const read = (table: TableName) => this.db.getAllAsync<Row>(`SELECT ${Object.keys(TABLES[table]).join(', ')} FROM ${table}`, []);
    return { app: 'expense-tracker', format: BACKUP_FORMAT, madeOn: today, accounts: await read('accounts'), categories: await read('categories'), entries: await read('entries'), settings: await read('settings') };
  }

  /** Replaces everything in the app. If any row is refused, the database goes back to how it was. */
  async restore(backup: Backup): Promise<void> {
    const { appLock, askedToNotify } = await this.settings();
    await this.db.withTransactionAsync(async () => {
      for (const table of ['entries', 'categories', 'accounts', 'settings'] as const) await this.db.runAsync(`DELETE FROM ${table}`, []);
      for (const table of ['accounts', 'categories', 'entries', 'settings'] as const) {
        const columns = Object.keys(TABLES[table]);
        const sql = `INSERT INTO ${table} (${columns.join(', ')}) VALUES (${columns.map(() => '?').join(', ')})`;
        for (const row of backup[table]) await this.db.runAsync(sql, columns.map((c) => row[c]));
      }
      // These belong to this phone, not to the file.
      await this.writeSettings({ appLock, askedToNotify, lastBackupOn: backup.madeOn });
    });
  }

  // First launch

  async setUp(input: { today: Day; walletCash: Paise; bank: { name: string; color: string; balance: Paise } | null; weeklyLimit: Paise }): Promise<void> {
    if ((await this.settings()).startedOn) throw new Error('The app is already set up.');
    await this.db.withTransactionAsync(async () => {
      for (const c of DEFAULT_CATEGORIES) {
        await this.db.runAsync(
          'INSERT INTO categories (id, name, icon, label, is_fixed, position, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
          [c.id, c.name, c.icon, c.label, c.isFixed ? 1 : 0, c.position, this.now()],
        );
      }
      await this.insertAccount({ name: 'Wallet', kind: 'cash', color: 'green', isSavings: false, opening: input.walletCash, today: input.today });
      if (input.bank) {
        await this.insertAccount({ name: input.bank.name, kind: 'bank', color: input.bank.color, isSavings: false, opening: input.bank.balance, today: input.today });
      }
      await this.writeSettings({ weeklyLimit: input.weeklyLimit, startedOn: input.today });
    });
  }

  // Accounts

  async accounts(): Promise<Account[]> {
    const rows = await this.db.getAllAsync<AccountRow>('SELECT * FROM accounts WHERE deleted_at IS NULL ORDER BY position', []);
    return rows.map(toAccount);
  }

  async balances(): Promise<(Account & { balance: Paise })[]> {
    const [accounts, entries] = [await this.accounts(), await this.entries()];
    return accounts.map((a) => ({ ...a, balance: balanceOf(a, entries) }));
  }

  async addBank(input: { name: string; color: string; isSavings: boolean; balance: Paise; today: Day }): Promise<string> {
    return this.insertAccount({ name: input.name, kind: 'bank', color: input.color, isSavings: input.isSavings, opening: input.balance, today: input.today });
  }

  private async insertAccount(a: { name: string; kind: Account['kind']; color: string; isSavings: boolean; opening: Paise; today: Day }): Promise<string> {
    const id = this.newId();
    await this.db.runAsync(
      `INSERT INTO accounts (id, name, kind, color, is_savings, opening, checked_on, position, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, (SELECT COALESCE(MAX(position), -1) + 1 FROM accounts), ?)`,
      [id, a.name, a.kind, a.color, a.isSavings ? 1 : 0, a.opening, a.today, this.now()],
    );
    return id;
  }

  /**
   * Makes the app match the real balance. Any gap is saved as Unlogged, so totals stay right
   * and you can see how much you forget to log. Returns the gap: positive means money was missing.
   */
  async fixBalance(accountId: string, real: Paise, today: Day): Promise<Paise> {
    const account = (await this.balances()).find((a) => a.id === accountId);
    if (!account) throw new Error('That account no longer exists.');
    const gap = account.balance - real;
    await this.db.withTransactionAsync(async () => {
      if (gap > 0) await this.insertEntry({ type: 'spend', amount: gap, day: today, accountId, toAccountId: null, categoryId: UNLOGGED, label: 'want', name: 'Unlogged', source: 'fix' });
      if (gap < 0) await this.insertEntry({ type: 'income', amount: -gap, day: today, accountId, toAccountId: null, categoryId: null, label: null, name: 'Unlogged', source: 'fix' });
      await this.db.runAsync('UPDATE accounts SET checked_on = ?, updated_at = ? WHERE id = ?', [today, this.now(), accountId]);
    });
    return gap;
  }

  // Categories

  async categories(): Promise<Category[]> {
    const rows = await this.db.getAllAsync<CategoryRow>('SELECT * FROM categories WHERE deleted_at IS NULL ORDER BY position', []);
    return rows.map(toCategory);
  }

  async setCategoryLabel(id: string, label: Label): Promise<void> {
    await this.db.runAsync('UPDATE categories SET label = ?, updated_at = ? WHERE id = ?', [label, this.now(), id]);
  }

  /** Swaps a category with the one above it. The first 7 show on the Add spend screen. */
  async moveCategoryUp(id: string): Promise<void> {
    // Unlogged never shows in the list, so it mustn't take a turn.
    const all = (await this.categories()).filter((c) => c.id !== UNLOGGED);
    const i = all.findIndex((c) => c.id === id);
    if (i < 1) return;
    const [above, moved] = [all[i - 1], all[i]];
    await this.db.withTransactionAsync(async () => {
      for (const [category, position] of [[moved, above.position], [above, moved.position]] as const) {
        await this.db.runAsync('UPDATE categories SET position = ?, updated_at = ? WHERE id = ?', [position, this.now(), category.id]);
      }
    });
  }

  async addCategory(name: string, label: Label): Promise<string> {
    const clean = name.trim();
    if (!clean) throw new Error('Give the category a name.');
    if ((await this.categories()).some((c) => c.name.toLowerCase() === clean.toLowerCase())) throw new Error(`You already have ${clean}.`);
    const id = this.newId();
    await this.db.runAsync(
      'INSERT INTO categories (id, name, icon, label, is_fixed, position, updated_at) VALUES (?, ?, ?, ?, 0, (SELECT MAX(position) + 1 FROM categories), ?)',
      [id, clean, 'tag', label, this.now()],
    );
    return id;
  }

  // Entries

  addSpend(s: NewSpend): Promise<string> {
    return this.insertEntry({ type: 'spend', amount: s.amount, day: s.day, accountId: s.accountId, toAccountId: null, categoryId: s.categoryId, label: s.label, name: s.name?.trim() ?? '', source: s.source ?? 'manual' });
  }

  addIncome(i: NewIncome): Promise<string> {
    return this.insertEntry({ type: 'income', amount: i.amount, day: i.day, accountId: i.accountId, toAccountId: null, categoryId: null, label: null, name: i.name?.trim() ?? '', source: i.source ?? 'manual' });
  }

  addTransfer(t: NewTransfer): Promise<string> {
    return this.insertEntry({ type: 'transfer', amount: t.amount, day: t.day, accountId: t.fromId, toAccountId: t.toId, categoryId: null, label: null, name: t.name?.trim() ?? '', source: t.source ?? 'manual' });
  }

  private async insertEntry(e: Omit<Entry, 'id'>): Promise<string> {
    const id = this.newId();
    const now = this.now();
    await this.db.runAsync(
      `INSERT INTO entries (id, type, amount, day, account_id, to_account_id, category_id, label, name, source, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [id, e.type, e.amount, e.day, e.accountId, e.toAccountId, e.categoryId, e.label, e.name, e.source, now, now],
    );
    return id;
  }

  async editSpend(id: string, s: Required<Omit<NewSpend, 'source'>>): Promise<void> {
    await this.db.runAsync(
      `UPDATE entries SET amount = ?, day = ?, account_id = ?, category_id = ?, label = ?, name = ?, updated_at = ?
       WHERE id = ? AND type = 'spend' AND deleted_at IS NULL`,
      [s.amount, s.day, s.accountId, s.categoryId, s.label, s.name.trim(), this.now(), id],
    );
  }

  /** Marked as deleted rather than erased, so Undo works and sync can pass the deletion on. */
  async deleteEntry(id: string): Promise<void> {
    await this.db.runAsync('UPDATE entries SET deleted_at = ?, updated_at = ? WHERE id = ?', [this.now(), this.now(), id]);
  }

  async undoDelete(id: string): Promise<void> {
    await this.db.runAsync('UPDATE entries SET deleted_at = NULL, updated_at = ? WHERE id = ?', [this.now(), id]);
  }

  /** Newest first. Searching or filtering shows spends only. */
  async entries(filter: EntryFilter = {}): Promise<Entry[]> {
    const where = ['e.deleted_at IS NULL'];
    const params: Param[] = [];
    const add = (sql: string, ...values: Param[]) => {
      where.push(sql);
      params.push(...values);
    };
    const search = filter.search?.trim();
    if (search || filter.categoryId || filter.accountKind || filter.label) add("e.type = 'spend'");
    if (search) {
      const like = `%${search.replace(/[\\%_]/g, '\\$&')}%`;
      const digits = search.replace(/[₹,\s]/g, '');
      const amount = /^\d{1,9}(\.\d{1,2})?$/.test(digits) ? Math.round(Number(digits) * 100) : -1;
      add("(e.name LIKE ? ESCAPE '\\' OR c.name LIKE ? ESCAPE '\\' OR e.amount = ?)", like, like, amount);
    }
    if (filter.categoryId) add('e.category_id = ?', filter.categoryId);
    if (filter.accountKind) add('a.kind = ?', filter.accountKind);
    if (filter.label) add('e.label = ?', filter.label);
    if (filter.range) add('e.day BETWEEN ? AND ?', filter.range.from, filter.range.to);
    const rows = await this.db.getAllAsync<EntryRow>(
      `SELECT e.* FROM entries e
       JOIN accounts a ON a.id = e.account_id
       LEFT JOIN categories c ON c.id = e.category_id
       WHERE ${where.join(' AND ')}
       ORDER BY e.day DESC, e.created_at DESC, e.rowid DESC`,
      params,
    );
    return rows.map(toEntry);
  }
}

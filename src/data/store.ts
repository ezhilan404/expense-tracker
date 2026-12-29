import { balanceOf } from '../rules/balances';
import { nextDue, type Bill, type Every } from '../rules/bills';
import { DEFAULT_CATEGORIES, UNLOGGED } from '../rules/categories';
import type { Day, Range } from '../rules/dates';
import type { ImportItem, Payee } from '../rules/import';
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
  notifyBills: boolean;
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
  notifyBills: true,
  askedToNotify: false,
  appLock: false,
  look: 'phone',
  lastBackupOn: null,
};

export type NewSpend = { amount: Paise; day: Day; accountId: string; categoryId: string; label: Label; name?: string; source?: 'manual' | 'import' };
export type NewIncome = { amount: Paise; day: Day; accountId: string; name?: string; source?: 'manual' | 'import' };
export type NewTransfer = { amount: Paise; day: Day; fromId: string; toId: string; name?: string; source?: 'manual' | 'import' };
export type BillDetails = Omit<Bill, 'id' | 'anchor'>;
export type EntryFilter = { search?: string; categoryId?: string; accountKind?: 'cash' | 'bank'; label?: Label; range?: Range };

type AccountRow = { id: string; name: string; kind: Account['kind']; color: string; is_savings: number; opening: number; opened_on: string | null; checked_on: string | null };
type CategoryRow = { id: string; name: string; icon: string; label: Label; is_fixed: number; position: number };
type EntryRow = {
  id: string; type: Entry['type']; amount: number; day: string; account_id: string; to_account_id: string | null;
  category_id: string | null; label: Label | null; name: string; source: Entry['source'];
  bill_id: string | null; bill_due: string | null; import_ref: string | null;
};
type BillRow = { id: string; name: string; amount: number; amount_changes: number; category_id: string; account_id: string; every: Every; due: string; anchor: number };

const toAccount = (r: AccountRow): Account => ({ id: r.id, name: r.name, kind: r.kind, color: r.color, isSavings: !!r.is_savings, opening: r.opening, openedOn: r.opened_on, checkedOn: r.checked_on });
const toCategory = (r: CategoryRow): Category => ({ id: r.id, name: r.name, icon: r.icon, label: r.label, isFixed: !!r.is_fixed, position: r.position });
const toEntry = (r: EntryRow): Entry => ({
  id: r.id, type: r.type, amount: r.amount, day: r.day, accountId: r.account_id, toAccountId: r.to_account_id,
  categoryId: r.category_id, label: r.label, name: r.name, source: r.source, billId: r.bill_id, importRef: r.import_ref,
});
const toBill = (r: BillRow): Bill => ({
  id: r.id, name: r.name, amount: r.amount, amountChanges: !!r.amount_changes, categoryId: r.category_id, accountId: r.account_id, every: r.every, due: r.due, anchor: r.anchor,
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
    return { app: 'expense-tracker', format: BACKUP_FORMAT, madeOn: today, accounts: await read('accounts'), categories: await read('categories'), bills: await read('bills'), entries: await read('entries'), payees: await read('payees'), left_out: await read('left_out'), settings: await read('settings') };
  }

  /** Replaces everything in the app. If any row is refused, the database goes back to how it was. */
  async restore(backup: Backup): Promise<void> {
    const { appLock, askedToNotify } = await this.settings();
    await this.db.withTransactionAsync(async () => {
      for (const table of ['left_out', 'payees', 'entries', 'bills', 'categories', 'accounts', 'settings'] as const) await this.db.runAsync(`DELETE FROM ${table}`, []);
      for (const table of ['accounts', 'categories', 'bills', 'entries', 'payees', 'left_out', 'settings'] as const) {
        const columns = Object.keys(TABLES[table]);
        const sql = `INSERT INTO ${table} (${columns.join(', ')}) VALUES (${columns.map(() => '?').join(', ')})`;
        for (const row of backup[table]) await this.db.runAsync(sql, columns.map((c) => row[c]));
      }
      // Backups from before format 3 don't say when an account was added.
      await this.db.runAsync(`UPDATE accounts SET opened_on = (SELECT trim(value, '"') FROM settings WHERE key = 'startedOn') WHERE opened_on IS NULL`, []);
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
      `INSERT INTO accounts (id, name, kind, color, is_savings, opening, checked_on, opened_on, position, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, (SELECT COALESCE(MAX(position), -1) + 1 FROM accounts), ?)`,
      [id, a.name, a.kind, a.color, a.isSavings ? 1 : 0, a.opening, a.today, a.today, this.now()],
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

  private async insertEntry(e: Omit<Entry, 'id' | 'billId' | 'importRef'>, bill?: Bill, from?: { ref: string; importId: string }): Promise<string> {
    const id = this.newId();
    const now = this.now();
    await this.db.runAsync(
      `INSERT INTO entries (id, type, amount, day, account_id, to_account_id, category_id, label, name, source, created_at, updated_at, bill_id, bill_due, import_ref, import_id)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [id, e.type, e.amount, e.day, e.accountId, e.toAccountId, e.categoryId, e.label, e.name, e.source, now, now, bill?.id ?? null, bill?.due ?? null, from?.ref ?? null, from?.importId ?? null],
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
    await this.db.withTransactionAsync(() => this.markDeleted(id));
  }

  private async markDeleted(id: string): Promise<void> {
    const payment = await this.latestPayment(id);
    if (payment) await this.setDue(payment.bill, payment.entry.bill_due!);
    await this.db.runAsync('UPDATE entries SET deleted_at = ?, updated_at = ? WHERE id = ?', [this.now(), this.now(), id]);
  }

  async undoDelete(id: string): Promise<void> {
    await this.db.withTransactionAsync(async () => {
      await this.db.runAsync('UPDATE entries SET deleted_at = NULL, updated_at = ? WHERE id = ?', [this.now(), id]);
      const payment = await this.latestPayment(id);
      if (payment) await this.setDue(payment.bill, nextDue({ ...payment.bill, due: payment.entry.bill_due! }, payment.entry.day));
    });
  }

  // Bills

  /** The next one due comes first. */
  async bills(): Promise<Bill[]> {
    return (await this.db.getAllAsync<BillRow>('SELECT * FROM bills WHERE deleted_at IS NULL ORDER BY due, name', [])).map(toBill);
  }

  async addBill(b: BillDetails): Promise<string> {
    const id = this.newId();
    await this.db.runAsync(
      `INSERT INTO bills (id, name, amount, amount_changes, category_id, account_id, every, due, anchor, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [id, b.name.trim(), b.amount, b.amountChanges ? 1 : 0, b.categoryId, b.accountId, b.every, b.due, Number(b.due.slice(8)), this.now()],
    );
    return id;
  }

  async editBill(id: string, b: BillDetails): Promise<void> {
    // A bill on the 31st can be due on 28 February. Only picking a new date changes its day.
    await this.db.runAsync(
      `UPDATE bills SET anchor = CASE WHEN due = ? THEN anchor ELSE ? END, name = ?, amount = ?, amount_changes = ?, category_id = ?, account_id = ?, every = ?, due = ?, updated_at = ? WHERE id = ?`,
      [b.due, Number(b.due.slice(8)), b.name.trim(), b.amount, b.amountChanges ? 1 : 0, b.categoryId, b.accountId, b.every, b.due, this.now(), id],
    );
  }

  /** What was already paid stays in History. */
  async deleteBill(id: string): Promise<void> {
    await this.db.runAsync('UPDATE bills SET deleted_at = ?, updated_at = ? WHERE id = ?', [this.now(), this.now(), id]);
  }

  async undoDeleteBill(id: string): Promise<void> {
    await this.db.runAsync('UPDATE bills SET deleted_at = NULL, updated_at = ? WHERE id = ?', [this.now(), id]);
  }

  /** Logs the payment and moves the bill to its next date. Deleting that entry moves it back. */
  async payBill(id: string, amount: Paise, today: Day): Promise<string> {
    const bill = (await this.bills()).find((b) => b.id === id);
    if (!bill) throw new Error('That bill no longer exists.');
    const label = (await this.categories()).find((c) => c.id === bill.categoryId)?.label ?? 'need';
    let entryId = '';
    await this.db.withTransactionAsync(async () => {
      entryId = await this.insertEntry({ type: 'spend', amount, day: today, accountId: bill.accountId, toAccountId: null, categoryId: bill.categoryId, label, name: bill.name, source: 'manual' }, bill);
      // The last amount is the best guess for the next one.
      if (bill.amountChanges) await this.db.runAsync('UPDATE bills SET amount = ? WHERE id = ?', [amount, id]);
      await this.setDue(bill, nextDue(bill, today));
    });
    return entryId;
  }

  async skipBill(id: string): Promise<void> {
    const bill = (await this.bills()).find((b) => b.id === id);
    if (bill) await this.setDue(bill, nextDue(bill, bill.due));
  }

  async setBillDue(id: string, due: Day): Promise<void> {
    await this.setDue({ id }, due);
  }

  private async setDue(bill: { id: string }, due: Day): Promise<void> {
    await this.db.runAsync('UPDATE bills SET due = ?, updated_at = ? WHERE id = ?', [due, this.now(), bill.id]);
  }

  /** The bill an entry paid, but only if it's the newest payment: older ones don't change what's due. */
  private async latestPayment(entryId: string): Promise<{ bill: Bill; entry: EntryRow } | null> {
    const entry = await this.db.getFirstAsync<EntryRow & { created_at: number }>('SELECT * FROM entries WHERE id = ? AND deleted_at IS NULL AND bill_due IS NOT NULL', [entryId]);
    if (!entry?.bill_id) return null;
    const newer = await this.db.getFirstAsync('SELECT id FROM entries WHERE bill_id = ? AND deleted_at IS NULL AND created_at > ?', [entry.bill_id, entry.created_at]);
    const bill = (await this.bills()).find((b) => b.id === entry.bill_id);
    return bill && !newer ? { bill, entry } : null;
  }

  // Statement imports

  async payees(): Promise<Payee[]> {
    const rows = await this.db.getAllAsync<{ key: string; choice: string }>('SELECT key, choice FROM payees ORDER BY updated_at DESC', []);
    return rows.map((r) => ({ key: r.key, choice: JSON.parse(r.choice) }));
  }

  /** Payments you chose to leave out of the app. */
  async leftOut(accountId: string): Promise<string[]> {
    return (await this.db.getAllAsync<{ ref: string }>('SELECT ref FROM left_out WHERE account_id = ?', [accountId])).map((r) => r.ref);
  }

  /** Saves everything that's decided, or nothing at all. Returns an id that undoes the whole import. */
  async saveImport(accountId: string, items: ImportItem[], remember: Payee[]): Promise<string> {
    const importId = this.newId();
    await this.db.withTransactionAsync(async () => {
      for (const p of remember) {
        await this.db.runAsync('INSERT INTO payees (key, choice, updated_at) VALUES (?, ?, ?) ON CONFLICT (key) DO UPDATE SET choice = excluded.choice, updated_at = excluded.updated_at', [p.key, JSON.stringify(p.choice), this.now()]);
      }
      const labels = new Map((await this.categories()).map((c) => [c.id, c.label]));
      for (const { row, name, status, match, choice } of items) {
        const from = { ref: row.ref, importId };
        const base = { amount: row.amount, day: row.day, accountId, toAccountId: null, categoryId: null, label: null, name, source: 'import' as const };
        if (status === 'same' && match) {
          await this.db.runAsync('UPDATE entries SET import_ref = ?, updated_at = ? WHERE id = ?', [row.ref, this.now(), match.id]);
        } else if (status !== 'new' || !choice) {
          continue;
        } else if (choice.kind === 'skip') {
          await this.db.runAsync('INSERT OR REPLACE INTO left_out (account_id, ref, import_id, updated_at) VALUES (?, ?, ?, ?)', [accountId, row.ref, importId, this.now()]);
        } else if (choice.kind === 'income') {
          await this.insertEntry({ ...base, type: 'income' }, undefined, from);
        } else if (choice.kind === 'transfer') {
          const [out, into] = row.direction === 'out' ? [accountId, choice.accountId] : [choice.accountId, accountId];
          await this.insertEntry({ ...base, type: 'transfer', accountId: out, toAccountId: into }, undefined, from);
        } else if (choice.kind === 'bill') {
          const bill = (await this.bills()).find((b) => b.id === choice.billId);
          if (!bill) throw new Error('That bill no longer exists.');
          await this.insertEntry({ ...base, type: 'spend', categoryId: bill.categoryId, label: labels.get(bill.categoryId) ?? 'need', name: bill.name }, bill, from);
          if (bill.amountChanges) await this.db.runAsync('UPDATE bills SET amount = ? WHERE id = ?', [row.amount, bill.id]);
          await this.setDue(bill, nextDue(bill, row.day));
        } else {
          await this.insertEntry({ ...base, type: choice.kind, categoryId: choice.categoryId, label: choice.label }, undefined, from);
        }
      }
    });
    return importId;
  }

  /** Newest first, so a bill paid twice goes back to its first due date. */
  async undoImport(importId: string): Promise<void> {
    await this.db.withTransactionAsync(async () => {
      const rows = await this.db.getAllAsync<{ id: string }>('SELECT id FROM entries WHERE import_id = ? AND deleted_at IS NULL ORDER BY rowid DESC', [importId]);
      for (const { id } of rows) await this.markDeleted(id);
      await this.db.runAsync('DELETE FROM left_out WHERE import_id = ?', [importId]);
    });
  }

  /** Corrects the starting balance, when the statement shows it was entered wrong. */
  async shiftOpening(accountId: string, by: Paise, today: Day): Promise<void> {
    await this.db.runAsync('UPDATE accounts SET opening = opening + ?, checked_on = ?, updated_at = ? WHERE id = ?', [by, today, this.now(), accountId]);
  }

  /** Newest first. Searching or filtering shows spends and what was paid back. */
  async entries(filter: EntryFilter = {}): Promise<Entry[]> {
    const where = ['e.deleted_at IS NULL'];
    const params: Param[] = [];
    const add = (sql: string, ...values: Param[]) => {
      where.push(sql);
      params.push(...values);
    };
    const search = filter.search?.trim();
    if (search || filter.categoryId || filter.accountKind || filter.label) add("e.type IN ('spend', 'refund')");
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

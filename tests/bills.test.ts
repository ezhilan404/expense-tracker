import { beforeEach, describe, expect, it } from 'vitest';

import { readBackup } from '../src/data/backup';
import { migrate, MIGRATIONS } from '../src/data/schema';
import { DEFAULT_SETTINGS, Store, type BillDetails } from '../src/data/store';
import { billsThisMonth, dueSoon, nextDue, spentByDay, stillToPay, type Bill } from '../src/rules/bills';
import { DEFAULT_CATEGORIES } from '../src/rules/categories';
import { forecast, unusual } from '../src/rules/insights';
import { plan } from '../src/rules/reminders';
import { icici, memoryDb, newStore, rs, spend, wallet } from './helpers';

const THU = '2027-01-21';
const LONG_AGO = '2026-01-01';
const bill = (extra: Partial<Bill> = {}): Bill => ({ id: 'b', name: 'Rent', amount: rs(4000), amountChanges: false, categoryId: 'rent', accountId: 'i', every: 'month', due: '2027-01-22', anchor: 22, ...extra });

describe('due dates', () => {
  it('keeps the 31st through shorter months', () => {
    const b = { every: 'month' as const, anchor: 31 };
    expect(nextDue({ ...b, due: '2027-01-31' }, THU)).toBe('2027-02-28');
    expect(nextDue({ ...b, due: '2027-02-28' }, THU)).toBe('2027-03-31');
    expect(nextDue({ ...b, due: '2026-12-31' }, THU)).toBe('2027-01-31');
  });
  it('handles years and leap days', () => {
    expect(nextDue({ every: 'year', due: '2028-02-29', anchor: 29 }, THU)).toBe('2029-02-28');
    expect(nextDue({ every: 'year', due: '2027-02-28', anchor: 29 }, THU)).toBe('2028-02-29');
  });
  it('runs a late recharge from the day it was paid, and an early one from its due date', () => {
    const b = { every: '28' as const, due: '2027-01-10', anchor: 10 };
    expect(nextDue(b, '2027-01-14')).toBe('2027-02-11');
    expect(nextDue(b, '2027-01-08')).toBe('2027-02-07');
  });
});

it('counts a 28-day bill twice when it falls due twice', () => {
  expect(stillToPay([bill({ every: '28', due: '2027-01-01', amount: rs(299) })], '2027-01-31')).toBe(rs(598));
  expect(stillToPay([bill({ due: '2027-02-01' })], '2027-01-31')).toBe(0);
});

it('shows bills from the day before until they are paid', () => {
  expect(dueSoon([bill(), bill({ due: '2027-01-23' }), bill({ due: '2027-01-02' })], THU).map((b) => b.due)).toEqual(['2027-01-22', '2027-01-02']);
});

describe('insights', () => {
  it('uses real bills in the forecast, not last month’s guess', () => {
    const entries = [spend('2026-12-05', 3800, 'rent'), spend('2026-12-06', 500, 'bills'), spend('2027-01-05', 299, 'shopping', { billId: 'x' }), spend('2027-01-06', 210)];
    // Rent comes from the bill, electricity is still guessed, and the paid bill isn't part of the daily pace.
    expect(forecast(entries, DEFAULT_CATEGORIES, THU, LONG_AGO, [bill()])).toMatchObject({ perDay: rs(10), fixedDue: rs(4500), spent: rs(509) });
  });
  it('doesn’t call a paid bill unusual', () => {
    expect(unusual([spend(THU, 900, 'fun', { billId: 'x' })], DEFAULT_CATEGORIES, THU, LONG_AGO)).toEqual([]);
  });
});

it('reminds at 10 AM the day before and on the day', () => {
  const facts = { entries: [], accounts: [wallet, icici], categories: DEFAULT_CATEGORIES, bills: [bill(), bill({ id: 'e', name: 'Electricity', amount: rs(400), amountChanges: true, accountId: 'w' })], settings: { ...DEFAULT_SETTINGS, startedOn: LONG_AGO } };
  const planned = plan(facts, THU).filter((p) => p.id.startsWith('bill'));
  expect(planned[0]).toEqual({ id: 'bill-b-before', day: THU, hour: 10, minute: 0, opens: '/bills', title: 'Rent is due tomorrow', body: '₹4,000 from ICICI. Tap when it’s paid.' });
  expect(planned[1]).toMatchObject({ day: '2027-01-22', title: 'Rent is due today' });
  expect(planned[2].body).toBe('About ₹400 in cash. Tap when it’s paid.');
  expect(plan({ ...facts, settings: { ...facts.settings, notifyBills: false } }, THU).some((p) => p.id.startsWith('bill'))).toBe(false);
});

it('adds up spending by day for the widget', () => {
  expect(spentByDay([spend(THU, 10), spend(THU, 5, 'food', { accountId: 'i' }), spend(THU, 4000, 'rent'), spend('2026-12-01', 9)], DEFAULT_CATEGORIES, '2027-01-01')).toEqual({ everyday: { [THU]: rs(15) }, bills: { [THU]: rs(4000) } });
});

describe('paying', () => {
  let store: Store;
  let details: BillDetails;
  beforeEach(async () => {
    store = (await newStore()).store;
    await store.setUp({ today: THU, walletCash: rs(940), bank: { name: 'ICICI', color: 'copper', balance: rs(6240) }, weeklyLimit: rs(1500) });
    const bank = (await store.accounts())[1];
    details = { name: ' Rent ', amount: rs(4000), amountChanges: false, categoryId: 'rent', accountId: bank.id, every: 'month', due: '2027-01-31' };
  });
  const due = async () => (await store.bills())[0].due;

  it('logs the spend, moves the date, and goes back when that is deleted', async () => {
    const id = await store.addBill(details);
    const entry = await store.payBill(id, rs(4000), THU);
    expect((await store.entries())[0]).toMatchObject({ name: 'Rent', amount: rs(4000), label: 'need', billId: id, categoryId: 'rent' });
    expect((await store.balances())[1].balance).toBe(rs(2240));
    expect(billsThisMonth(await store.bills(), await store.entries(), THU)).toEqual({ toPay: 0, paid: rs(4000) });
    expect(await due()).toBe('2027-02-28');
    await store.deleteEntry(entry);
    expect(await due()).toBe('2027-01-31');
    await store.undoDelete(entry);
    expect(await due()).toBe('2027-02-28');
  });
  it('leaves the date alone when an older payment is deleted', async () => {
    const id = await store.addBill(details);
    const first = await store.payBill(id, rs(4000), THU);
    await store.payBill(id, rs(4000), '2027-02-20');
    await store.deleteEntry(first);
    expect(await due()).toBe('2027-03-31');
  });
  it('remembers the last amount when it changes each time', async () => {
    const id = await store.addBill({ ...details, amountChanges: true });
    await store.payBill(id, rs(450), THU);
    expect((await store.bills())[0].amount).toBe(rs(450));
  });
  it('keeps the 31st when only the amount is edited in February', async () => {
    const id = await store.addBill(details);
    await store.payBill(id, rs(4000), THU);
    await store.editBill(id, { ...details, amount: rs(4200), due: '2027-02-28' });
    await store.skipBill(id);
    expect(await due()).toBe('2027-03-31');
  });
  it('is part of the backup, and older backups still open', async () => {
    await store.payBill(await store.addBill(details), rs(4000), THU);
    const file = await store.backup(THU);
    const { store: fresh } = await newStore();
    await fresh.restore(readBackup(JSON.stringify(file)));
    expect(await fresh.bills()).toEqual(await store.bills());
    expect(await fresh.entries()).toEqual(await store.entries());

    const { bills: _, ...old } = file;
    const oldEntries = file.entries.map(({ bill_id: _a, bill_due: _b, ...e }) => e);
    await fresh.restore(readBackup(JSON.stringify({ ...old, format: 1, entries: oldEntries, accounts: file.accounts.map(({ opened_on: _c, ...a }) => a) })));
    expect(await fresh.bills()).toEqual([]);
    expect(await fresh.entries()).toHaveLength(1);
    expect((await fresh.accounts())[0].openedOn).toBe(THU);
  });
});

it('updates the app without losing what was logged before bills existed', async () => {
  const db = memoryDb();
  await db.execAsync(MIGRATIONS[0]);
  await db.execAsync("PRAGMA user_version = 1; INSERT INTO accounts VALUES ('w', 'Wallet', 'cash', 'green', 0, 94000, NULL, 0, 1, NULL); INSERT INTO categories VALUES ('food', 'Food', 'food', 'need', 0, 0, 1, NULL); INSERT INTO entries VALUES ('e1', 'spend', 4500, '2027-01-21', 'w', NULL, 'food', 'need', 'Lunch', 'manual', 1, 1, NULL); INSERT INTO settings VALUES ('startedOn', '\"2027-01-20\"', 1);");
  await migrate(db);
  const store = new Store(db, () => 'x');
  expect(await store.entries()).toMatchObject([{ id: 'e1', amount: 4500, billId: null }]);
  expect((await store.balances())[0]).toMatchObject({ balance: 89500, openedOn: '2027-01-20' });
  expect(await store.bills()).toEqual([]);
});

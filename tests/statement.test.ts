import { beforeEach, describe, expect, it } from 'vitest';

import { readBackup } from '../src/data/backup';
import type { Db } from '../src/data/db';
import { migrate, MIGRATIONS } from '../src/data/schema';
import type { Store } from '../src/data/store';
import { checkAgainst, planImport, readPayee, type Choice, type ImportItem } from '../src/rules/import';
import { split } from '../src/rules/insights';
import { readDay, readStatement, type Word } from '../src/rules/statement';
import { weekStatus } from '../src/rules/week';
import { icici, income, memoryDb, newStore, rs, spend, wallet } from './helpers';

type Line = [date: string, text: string[], out: string, into: string, balance: string];
const FOOTER = 'Never share your OTP';

/** Lays words out the way ICICI does: the payee a little above the date, the details below it. */
function page(lines: Line[], n = 1): Word[] {
  const words: Word[] = [];
  const put = (text: string, x: number, y: number, rightAt?: number) => {
    for (const t of text.split(' ').filter(Boolean)) {
      const width = t.length * 5;
      words.push({ page: n, x: rightAt ? rightAt - width : x, right: rightAt ?? x + width, y, text: t });
      x += width + 4;
    }
  };
  put('Transaction Date Transaction Remarks', 50, 90);
  put('Withdrawal', 398, 90);
  put('Deposit', 465, 90);
  put('Balance', 530, 90);
  lines.forEach(([date, text, out, into, balance], i) => {
    const y = 120 + i * 40;
    put(String(i + 1), 30, y);
    put(date, 60, y);
    text.forEach((t, j) => put(t, 190, y - 5 + j * 9.6));
    if (out) put(out, 0, y, 453);
    if (into) put(into, 0, y, 519);
    put(balance, 0, y, 571);
  });
  put(FOOTER, 200, 120 + lines.length * 40 + 60);
  return words;
}

const upi = (name: string, id: string, note = 'UPI') => [name, `UPI/${name}/${id}/${note}/SOME`, 'BANK/123456789012/HDFabc'];
const LINES: Line[] = [
  ['01.01.2027', upi('CORNER STO', 'XX11@ybl'), '90.00', '', '9910.00'],
  ['02.01.2027', upi('Asha K', 'XXasha@okaxis'), '', '290.00', '10200.00'],
  ['02.01.2027', ['Cash', 'NFS/CASH WDL/02-01-27/ATM12'], '2000.00', '', '8200.00'],
  ['03.01.2027', upi('Mr Landlor', 'XXrent@oksbi'), '7000.00', '', '1200.00'],
  ['04.01.2027', upi('CORNER STO', 'XX11@ybl'), '1,000.50', '', '199.50'],
];

describe('reading a statement', () => {
  it('reads dates the way Indian banks write them', () => {
    expect(['01.12.2026', '1/12/26', '01-Dec-2026', '1 Dec 2026', '31.02.2026', '12345'].map(readDay)).toEqual(['2026-12-01', '2026-12-01', '2026-12-01', '2026-12-01', null, null]);
  });
  it('reads amounts, directions and descriptions', () => {
    const rows = readStatement(page(LINES));
    expect(rows.map((r) => [r.day, r.direction, r.amount])).toEqual([
      ['2027-01-01', 'out', rs(90)], ['2027-01-02', 'in', rs(290)], ['2027-01-02', 'out', rs(2000)], ['2027-01-03', 'out', rs(7000)], ['2027-01-04', 'out', rs(1000.5)],
    ]);
    expect(rows[0].text).toBe('CORNER STO UPI/CORNER STO/XX11@ybl/UPI/SOME BANK/123456789012/HDFabc');
    expect(rows[4].text).not.toContain('Never');
    expect(new Set(rows.map((r) => r.ref)).size).toBe(5);
  });
  it('handles several pages, newest first, and a first row of money in', () => {
    expect(readStatement([...page(LINES.slice(0, 2)), ...page(LINES.slice(2), 2)])).toEqual(readStatement(page(LINES)));
    expect(readStatement(page([...LINES].reverse())).map((r) => r.ref)).toEqual(readStatement(page(LINES)).map((r) => r.ref));
    expect(readStatement(page(LINES.slice(1)))[0].direction).toBe('in');
    expect(readStatement(page([LINES[1]]))[0].direction).toBe('in');
    expect(readStatement(page([LINES[0]]))[0].direction).toBe('out');
  });
  it('refuses anything that doesn’t add up', () => {
    const wrong = LINES.map((l) => [...l] as Line);
    wrong[2][4] = '8300.00';
    expect(() => readStatement(page(wrong))).toThrow('nothing was imported');
    expect(() => readStatement(page([]))).toThrow('No payments');
  });
  it('finds the payee', () => {
    expect(readPayee('CORNER STO UPI/CORNER STO/XX11@ybl/UPI/SOME')).toEqual({ name: 'Corner Sto', key: 'corner sto|xx11@ybl', kind: 'other' });
    expect(readPayee('UPI-ASHA K-asha@okaxis-SBIN000-1234-UPI')).toMatchObject({ name: 'Asha K' });
    expect(readPayee('VISA trxn VSI/BOOKSHOP /202701021010/6344//TCS Rs0.00')).toMatchObject({ name: 'Bookshop' });
    expect(readPayee('Cash NFS/CASH WDL/02-01-27/ATM12')).toMatchObject({ kind: 'cash' });
    expect(readPayee('FOOD MAT UPI/FOOD MAT/XX1@ybl/UPI/X')).toMatchObject({ kind: 'other', name: 'Food Mat' });
  });
});

describe('importing into the app', () => {
  const START = '2027-01-01';
  let db: Db, store: Store, walletId: string, bankId: string;
  beforeEach(async () => {
    ({ db, store } = await newStore());
    await store.setUp({ today: START, walletCash: rs(500), bank: { name: 'ICICI', color: 'copper', balance: rs(10000) }, weeklyLimit: rs(2000) });
    [walletId, bankId] = (await store.accounts()).map((a) => a.id);
  });
  const rows = readStatement(page(LINES));
  const makePlan = async (list = rows) => {
    const accounts = await store.accounts();
    return planImport({ rows: list, account: accounts[1], accounts, entries: await store.entries(), categories: await store.categories(), bills: await store.bills(), payees: await store.payees(), leftOut: await store.leftOut(bankId) });
  };
  const food: Choice = { kind: 'spend', categoryId: 'food', label: 'need' };
  const set = (items: ImportItem[], choices: Record<number, Choice>) => items.map((i, n) => (choices[n] ? { ...i, choice: choices[n] } : i));
  const balances = async () => (await store.balances()).map((a) => a.balance / 100);
  const everything = { 0: food, 1: { kind: 'refund', categoryId: 'food', label: 'need' }, 3: { kind: 'spend', categoryId: 'rent', label: 'need' }, 4: food } satisfies Record<number, Choice>;

  it('asks about money in and unknown payees, and knows cash withdrawals', async () => {
    const { items } = await makePlan();
    expect(items.map((i) => i.choice)).toEqual([null, null, { kind: 'transfer', accountId: walletId }, null, null]);
  });
  it('ends on the bank’s own balance, and a second import adds nothing', async () => {
    await store.saveImport(bankId, set((await makePlan()).items, everything), []);
    expect(await balances()).toEqual([2500, 199.5]);
    expect(checkAgainst(rows, (await store.accounts())[1], await store.entries())).toEqual({ bank: rs(199.5), app: rs(199.5), extra: [] });
    expect((await makePlan()).items.every((i) => i.status === 'done')).toBe(true);
  });
  it('takes what a friend paid back off the week', async () => {
    await store.saveImport(bankId, set((await makePlan()).items, everything), []);
    const spentBy = async (today: string) => weekStatus({ today, entries: await store.entries(), accounts: await store.accounts(), categories: await store.categories(), weeklyLimit: rs(2000), startedOn: START }).spent;
    expect([await spentBy('2027-01-02'), await spentBy('2027-01-04')]).toEqual([rs(90 - 290), rs(1000.5)]);
    expect(await store.entries({ search: 'asha' })).toHaveLength(1);
  });
  it('leaves what isn’t decided for next time, and remembers what was left out', async () => {
    await store.saveImport(bankId, set((await makePlan()).items, { 0: food, 3: { kind: 'skip' } }), []);
    expect((await makePlan()).items.map((i) => i.status)).toEqual(['done', 'new', 'done', 'done', 'new']);
  });
  it('doesn’t add what was already typed in', async () => {
    const id = await store.addSpend({ amount: rs(90), day: '2027-01-02', accountId: bankId, categoryId: 'tea', label: 'want', name: 'Tea' });
    const { items } = await makePlan();
    expect(items[0]).toMatchObject({ status: 'same', match: { id } });
    await store.saveImport(bankId, items, []);
    expect((await store.entries()).filter((e) => e.amount === rs(90))).toHaveLength(1);
    expect((await makePlan()).items[0].status).toBe('done');
  });
  it('remembers payees', async () => {
    const { items } = await makePlan();
    await store.saveImport(bankId, set(items, { 0: food }), [{ key: items[0].payeeKey, choice: food }]);
    expect((await makePlan()).items[4].choice).toEqual(food);
  });
  it('pays a bill once and undoes the whole import', async () => {
    const billId = await store.addBill({ name: 'Rent', amount: rs(7000), amountChanges: false, categoryId: 'rent', accountId: bankId, every: 'month', due: '2027-01-05' });
    const { items } = await makePlan();
    expect(items[3].choice).toEqual({ kind: 'bill', billId });
    const importId = await store.saveImport(bankId, set(items, { 0: food, 1: { kind: 'skip' } }), []);
    expect((await store.bills())[0].due).toBe('2027-02-05');
    expect((await store.entries()).find((e) => e.billId)).toMatchObject({ name: 'Rent', day: '2027-01-03' });
    await store.undoImport(importId);
    expect((await store.bills())[0].due).toBe('2027-01-05');
    expect(await store.entries()).toEqual([]);
    expect((await makePlan()).items.every((i) => i.status === 'new')).toBe(true);
  });
  it('matches two payments to two equal bills, and never pays next month’s', async () => {
    const sip = { amount: rs(1500), amountChanges: false, categoryId: 'subscriptions', accountId: bankId, every: 'month' as const, due: '2027-01-07' };
    const a = await store.addBill({ ...sip, name: 'SIP one' });
    const b = await store.addBill({ ...sip, name: 'SIP two' });
    const three = readStatement(page([5000, 3500, 2000].map((bal): Line => ['07.01.2027', upi('BROKER', 'XXsip@indus', 'Subscripti'), '1500.00', '', `${bal}.00`])));
    const { items } = await makePlan(three);
    expect(items.map((i) => i.choice)).toEqual([{ kind: 'bill', billId: a }, { kind: 'bill', billId: b }, null]);
    await store.saveImport(bankId, items, []);
    expect((await store.bills()).map((x) => x.due)).toEqual(['2027-02-07', '2027-02-07']);
  });
  it('skips payments from before the starting balance', async () => {
    const older = readStatement(page([['31.12.2026', upi('OLD', 'XX1@ybl'), '10.00', '', '10000.00'], ...LINES]));
    expect(await makePlan(older)).toMatchObject({ early: 1, items: { length: 5 } });
  });
  it('shows what doesn’t match, and can correct the starting balance', async () => {
    await store.addSpend({ amount: rs(95), day: '2027-01-01', accountId: bankId, categoryId: 'tea', label: 'want', name: 'Typed wrong' });
    await store.saveImport(bankId, set((await makePlan()).items, everything), []);
    const check = checkAgainst(rows, (await store.accounts())[1], await store.entries());
    expect(check).toMatchObject({ bank: rs(199.5), app: rs(104.5), extra: [{ name: 'Typed wrong' }] });
    await store.shiftOpening(bankId, check.bank - check.app, '2027-01-04');
    expect((await balances())[1]).toBe(199.5);
  });
  it('is part of the backup', async () => {
    const { items } = await makePlan();
    await store.saveImport(bankId, set(items, { ...everything, 3: { kind: 'skip' } }), [{ key: items[0].payeeKey, choice: food }]);
    const file = await store.backup(START);
    const fresh = await newStore();
    await fresh.store.restore(readBackup(JSON.stringify(file)));
    expect(await fresh.store.entries()).toEqual(await store.entries());
    expect([await fresh.store.payees(), await fresh.store.leftOut(bankId)]).toEqual([await store.payees(), await store.leftOut(bankId)]);
    const { payees: _p, left_out: _l, ...old } = file;
    expect(readBackup(JSON.stringify({ ...old, format: 3 })).payees).toEqual([]);
  });
  it('keeps the data of version 1.0.0', async () => {
    const old = memoryDb();
    await old.execAsync(MIGRATIONS[0]);
    await old.execAsync(MIGRATIONS[1]);
    await old.execAsync("PRAGMA user_version = 2; INSERT INTO accounts VALUES ('w', 'Wallet', 'cash', 'green', 0, 94000, NULL, 0, 1, NULL); INSERT INTO categories VALUES ('food', 'Food', 'food', 'need', 0, 0, 1, NULL); INSERT INTO bills VALUES ('b', 'Mess', 5000, 0, 'food', 'w', 'month', '2027-02-01', 1, 1, NULL); INSERT INTO entries VALUES ('e1', 'spend', 4500, '2027-01-21', 'w', NULL, 'food', 'need', 'Lunch', 'manual', 1, 1, NULL, 'b', '2027-01-01'); INSERT INTO settings VALUES ('startedOn', '\"2027-01-20\"', 1);");
    await migrate(old);
    const { Store: S } = await import('../src/data/store');
    const kept = new S(old, () => 'x');
    expect(await kept.entries()).toMatchObject([{ id: 'e1', name: 'Lunch', billId: 'b', importRef: null }]);
    expect((await kept.balances())[0].balance).toBe(89500);
  });
  it('doesn’t count a payback as money received', () => {
    const list = [income('2027-01-02', 1000), spend('2027-01-02', 300, 'food', { accountId: 'i' }), spend('2027-01-03', 100, 'food', { type: 'refund', accountId: 'i' })];
    expect(split(list, [wallet, icici], { from: '2027-01-01', to: '2027-01-31' })).toMatchObject({ received: rs(1000), amounts: { need: rs(200) } });
  });
});

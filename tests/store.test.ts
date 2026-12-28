import { beforeEach, describe, expect, it } from 'vitest';

import type { Db } from '../src/data/db';
import { migrate } from '../src/data/schema';
import type { Store } from '../src/data/store';
import { newStore, rs } from './helpers';

const THU = '2027-01-21';
let db: Db, store: Store, walletId: string, bankId: string;

beforeEach(async () => {
  ({ db, store } = await newStore());
  await store.setUp({ today: THU, walletCash: rs(940), bank: { name: 'ICICI', color: 'copper', balance: rs(6240) }, weeklyLimit: rs(1500) });
  [walletId, bankId] = (await store.accounts()).map((a) => a.id);
});

const balances = async () => (await store.balances()).map((a) => a.balance / 100);
const lunch = () => store.addSpend({ amount: rs(80), day: THU, accountId: walletId, categoryId: 'food', label: 'need', name: 'Lunch' });

describe('first launch', () => {
  it('creates the accounts, categories and limit', async () => {
    expect(await balances()).toEqual([940, 6240]);
    expect(await store.categories()).toHaveLength(14);
    expect(await store.settings()).toMatchObject({ startedOn: THU, weeklyLimit: rs(1500), appLock: false, notifyEvening: false });
  });
  it("can't run twice", async () => {
    await expect(store.setUp({ today: THU, walletCash: 0, bank: null, weeklyLimit: rs(1) })).rejects.toThrow('already set up');
    expect(await store.accounts()).toHaveLength(2);
  });
  it('works with cash only', async () => {
    const fresh = await newStore();
    await fresh.store.setUp({ today: THU, walletCash: 0, bank: null, weeklyLimit: rs(1000) });
    expect(await fresh.store.accounts()).toHaveLength(1);
  });
});

describe('entries', () => {
  it('spends, receives and withdraws', async () => {
    await lunch();
    await store.addIncome({ amount: rs(2000), day: THU, accountId: bankId });
    await store.addTransfer({ amount: rs(1500), day: THU, fromId: bankId, toId: walletId });
    expect(await balances()).toEqual([2360, 6740]);
  });
  it('edits, deletes and undoes', async () => {
    const id = await lunch();
    await store.editSpend(id, { amount: rs(100), day: THU, accountId: bankId, categoryId: 'fun', label: 'want', name: ' Movie ' });
    expect(await store.entries()).toMatchObject([{ name: 'Movie', amount: rs(100), label: 'want' }]);
    expect(await balances()).toEqual([940, 6140]);
    await store.deleteEntry(id);
    expect(await store.entries()).toEqual([]);
    expect(await balances()).toEqual([940, 6240]);
    await store.undoDelete(id);
    expect(await balances()).toEqual([940, 6140]);
  });
  it('searches and filters', async () => {
    await lunch();
    await store.addSpend({ amount: rs(199), day: THU, accountId: bankId, categoryId: 'recharge', label: 'need', name: '100% data pack' });
    await store.addTransfer({ amount: rs(80), day: THU, fromId: bankId, toId: walletId });
    const names = async (f: Parameters<Store['entries']>[0]) => (await store.entries(f)).map((e) => e.name);
    expect(await names({})).toHaveLength(3);
    expect(await names({ search: 'lun' })).toEqual(['Lunch']);
    expect(await names({ search: 'FOOD' })).toEqual(['Lunch']);
    expect(await names({ search: '₹80' })).toEqual(['Lunch']);
    expect(await names({ search: '%' })).toEqual(['100% data pack']);
    expect(await names({ search: "x' OR 1=1 --" })).toEqual([]);
    expect(await names({ accountKind: 'bank' })).toEqual(['100% data pack']);
    expect(await names({ categoryId: 'food', label: 'need', accountKind: 'cash' })).toEqual(['Lunch']);
    expect(await names({ range: { from: '2027-01-22', to: '2027-01-31' } })).toEqual([]);
  });
  it('refuses entries that make no sense', async () => {
    await expect(store.addSpend({ amount: 0, day: THU, accountId: walletId, categoryId: 'food', label: 'need' })).rejects.toThrow();
    await expect(store.addSpend({ amount: 100, day: '21/01/2027', accountId: walletId, categoryId: 'food', label: 'need' })).rejects.toThrow();
    await expect(store.addSpend({ amount: 100, day: THU, accountId: 'nope', categoryId: 'food', label: 'need' })).rejects.toThrow();
    await expect(store.addTransfer({ amount: 100, day: THU, fromId: walletId, toId: walletId })).rejects.toThrow();
  });
});

describe('fixing a balance', () => {
  it('saves missing money as an Unlogged spend', async () => {
    expect(await store.fixBalance(walletId, rs(900), THU)).toBe(rs(40));
    expect(await balances()).toEqual([900, 6240]);
    expect(await store.entries()).toMatchObject([{ type: 'spend', categoryId: 'unlogged', amount: rs(40), source: 'fix' }]);
  });
  it('saves extra money as Unlogged money received', async () => {
    expect(await store.fixBalance(bankId, rs(6300), THU)).toBe(-rs(60));
    expect(await balances()).toEqual([940, 6300]);
  });
  it('adds nothing when it already matches', async () => {
    expect(await store.fixBalance(walletId, rs(940), THU)).toBe(0);
    expect(await store.entries()).toEqual([]);
  });
});

describe('categories', () => {
  const names = async () => (await store.categories()).map((c) => c.name);
  it('moves one up, and leaves the first where it is', async () => {
    await store.moveCategoryUp('rent');
    expect((await names()).slice(5, 8)).toEqual(['Shopping', 'Rent', 'Fun']);
    await store.moveCategoryUp('food');
    expect((await names())[0]).toBe('Food');
  });
  it('changes the default label without touching old spends', async () => {
    await lunch();
    await store.setCategoryLabel('food', 'want');
    expect((await store.categories())[0].label).toBe('want');
    expect((await store.entries())[0].label).toBe('need');
  });
  it('adds one, but never the same name twice', async () => {
    const id = await store.addCategory(' Gym ', 'want');
    expect((await store.categories()).at(-1)).toMatchObject({ id, name: 'Gym', label: 'want', isFixed: false });
    await store.moveCategoryUp(id);
    expect((await names()).indexOf('Gym')).toBeLessThan((await names()).indexOf('Education'));
    await expect(store.addCategory('gym', 'need')).rejects.toThrow('already have');
    await expect(store.addCategory('  ', 'need')).rejects.toThrow('name');
  });
});

describe('a second bank', () => {
  it('counts money moved to savings', async () => {
    const savings = await store.addBank({ name: 'IDFC FIRST', color: 'plum', isSavings: true, balance: 0, today: THU });
    await store.addTransfer({ amount: rs(1000), day: THU, fromId: bankId, toId: savings });
    expect(await balances()).toEqual([940, 5240, 1000]);
    expect((await store.accounts())[2]).toMatchObject({ isSavings: true, color: 'plum' });
  });
});

it('keeps a spend from before setup out of the balance, but in the history', async () => {
  const before = await balances();
  const [cash] = await store.accounts();
  await store.addSpend({ amount: rs(300), day: '2027-01-15', accountId: cash.id, categoryId: 'food', label: 'need' });
  expect(await balances()).toEqual(before);
  expect(await store.entries()).toHaveLength(1);
  const id = (await store.entries())[0].id;
  await store.editSpend(id, { amount: rs(300), day: THU, accountId: cash.id, categoryId: 'food', label: 'need', name: '' });
  expect((await balances())[0]).toBe(before[0] - 300);
});

describe('database', () => {
  it('keeps data when the app opens again', async () => {
    await lunch();
    await migrate(db);
    expect(await store.entries()).toHaveLength(1);
  });
  it('refuses data from a newer app version', async () => {
    await db.execAsync('PRAGMA user_version = 99');
    await expect(migrate(db)).rejects.toThrow('newer version');
  });
  it('remembers settings', async () => {
    await store.saveSettings({ look: 'dark', needsTarget: 60 });
    expect(await store.settings()).toMatchObject({ look: 'dark', needsTarget: 60, wantsTarget: 30 });
  });
});

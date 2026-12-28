import { describe, expect, it } from 'vitest';

import { BACKUP_FORMAT, readBackup } from '../src/data/backup';
import { DEFAULT_SETTINGS } from '../src/data/store';
import { DEFAULT_CATEGORIES } from '../src/rules/categories';
import { plan, warningsAfter, type Facts } from '../src/rules/reminders';
import { icici, newStore, rs, spend, wallet } from './helpers';

// Thursday 21 January 2027. The week is 18 to 24.
const THU = '2027-01-21';
const facts = (entries: Facts['entries'], settings: Partial<Facts['settings']> = {}): Facts => ({
  entries, accounts: [wallet, icici], categories: DEFAULT_CATEGORIES, bills: [], settings: { ...DEFAULT_SETTINGS, startedOn: '2026-11-02', ...settings },
});
const adding = (old: Facts['entries'], next: Facts['entries'][number], settings = {}) => warningsAfter(facts(old, settings), facts([next, ...old], settings), THU);

describe('cash limit warnings', () => {
  const old = [spend(THU, 1100)];
  it('warns once at 80% and once at the limit', () => {
    expect(adding(old, spend(THU, 99))).toEqual([]);
    expect(adding(old, spend(THU, 100))).toEqual([{ title: 'Most of this week’s limit is spent', body: '₹300 left till Sunday, about ₹75 a day.', opens: '/' }]);
    expect(adding([spend(THU, 1250)], spend(THU, 20))).toEqual([]);
    expect(adding([spend(THU, 1250)], spend(THU, 270))[0].body).toBe('₹1,520 spent of ₹1,500. It starts fresh on Monday.');
  });
  it('counts UPI, but ignores rent, older weeks and switched-off warnings', () => {
    expect(adding(old, spend(THU, 400, 'food', { accountId: 'i' }))[0].title).toBe('You’ve reached this week’s limit');
    expect(adding(old, spend(THU, 900, 'rent', { accountId: 'i' }))).toEqual([]);
    expect(adding(old, spend('2027-01-15', 900))).toEqual([]);
    expect(adding(old, spend(THU, 900), { notifyCashLimit: false })).toEqual([]);
  });
  it('stays quiet when the limit changes, a spend is deleted or a backup is restored', () => {
    expect(warningsAfter(facts(old), facts(old, { weeklyLimit: rs(1000) }), THU)).toEqual([]);
    expect(warningsAfter(facts([spend(THU, 500), ...old]), facts(old), THU)).toEqual([]);
    expect(warningsAfter(facts([]), facts([spend(THU, 700), spend(THU, 800), ...old]), THU)).toEqual([]);
  });
});

it('warns about unusual spending once', () => {
  const past = ['2026-12-22', '2026-12-29', '2027-01-05', '2027-01-12'].map((d) => spend(d, 200, 'travel', { accountId: 'i' }));
  const on = { accountId: 'i' };
  const first = adding(past, spend(THU, 320, 'travel', on));
  expect(first).toEqual([{ title: 'Travel is higher than usual', body: '₹320 so far this week. You usually spend about ₹200.', opens: '/insights' }]);
  expect(adding([spend(THU, 320, 'travel', on), ...past], spend(THU, 50, 'travel', on))).toEqual([]);
});

describe('planned reminders', () => {
  it('puts the backup reminder in the Sunday summary', () => {
    const [first, second] = plan(facts([spend('2027-01-19', 400), spend(THU, 240, 'travel')]), THU);
    expect(first).toEqual({ id: 'week-0', day: '2027-01-24', hour: 20, minute: 0, opens: '/insights', title: 'You spent ₹640 this week', body: '₹860 under your limit. Most went on Food, ₹400. You haven’t made a backup yet.' });
    expect(second).toMatchObject({ day: '2027-01-31', title: 'Your week is ready' });
  });
  it('keeps bills apart from everyday spending', () => {
    const [first] = plan(facts([spend(THU, 240), spend(THU, 4000, 'rent')], { notifyBackup: false }), THU);
    expect(first).toMatchObject({ title: 'You spent ₹240 this week', body: '₹1,260 under your limit. Most went on Food, ₹240. You also paid ₹4,000 in bills.' });
    expect(plan(facts([spend(THU, 4000, 'rent')]), THU)[0].title).toBe('Only bills this week');
  });
  it('leaves the backup out if one was made this week', () => {
    expect(plan(facts([], { lastBackupOn: '2027-01-18' }), THU)[0].body).toBe('Add anything you remember, so your numbers stay right.');
    expect(plan(facts([], { lastBackupOn: '2027-01-17' }), THU)[0].body).toContain('Your last backup is 7 days old.');
  });
  it('sends the backup reminder alone when the summary is off', () => {
    const only = plan(facts([], { notifyWeeklySummary: false }), THU);
    expect(only.map((p) => p.id)).toEqual(['backup-0', 'backup-1', 'backup-2', 'backup-3']);
    expect(plan(facts([], { notifyWeeklySummary: false, notifyBackup: false }), THU)).toEqual([]);
  });
  it('skips the evening reminder on days with something logged', () => {
    const evenings = (e: Facts['entries']) => plan(facts(e, { notifyEvening: true }), THU).filter((p) => p.id.startsWith('evening')).map((p) => p.day);
    expect(evenings([]).slice(0, 2)).toEqual([THU, '2027-01-22']);
    expect(evenings([spend(THU, 20)])[0]).toBe('2027-01-22');
    expect(evenings([])).toHaveLength(14);
  });
  it('plans nothing before the first launch is finished', () => expect(plan(facts([], { startedOn: null }), THU)).toEqual([]));
});

describe('backup', () => {
  const filled = async () => {
    const { store } = await newStore();
    await store.setUp({ today: THU, walletCash: rs(940), bank: { name: 'ICICI', color: 'copper', balance: rs(6240) }, weeklyLimit: rs(1500) });
    const [w, b] = await store.accounts();
    await store.addSpend({ amount: rs(145.5), day: THU, accountId: w.id, categoryId: 'food', label: 'need', name: 'Lunch ₹' });
    await store.addTransfer({ amount: rs(500), day: THU, fromId: b.id, toId: w.id });
    await store.deleteEntry(await store.addIncome({ amount: rs(10), day: THU, accountId: b.id }));
    await store.addCategory('Gym', 'want');
    return store;
  };
  const everything = async (s: Awaited<ReturnType<typeof filled>>) => [await s.balances(), await s.entries(), await s.categories()];

  it('comes back the same on a new phone', async () => {
    const old = await filled();
    const { store: fresh } = await newStore();
    await fresh.restore(readBackup(JSON.stringify(await old.backup(THU))));
    expect(await everything(fresh)).toEqual(await everything(old));
    expect(await fresh.settings()).toEqual({ ...(await old.settings()), lastBackupOn: THU });
  });
  it('keeps this phone’s own lock setting', async () => {
    const store = await filled();
    const file = await store.backup(THU);
    await store.saveSettings({ appLock: true });
    await store.restore(file);
    expect((await store.settings()).appLock).toBe(true);
  });
  it('refuses other files and damaged ones', async () => {
    const good = await (await filled()).backup(THU);
    const bad = (change: object) => () => readBackup(JSON.stringify({ ...good, ...change }));
    expect(() => readBackup('hello')).toThrow('isn’t a backup');
    expect(() => readBackup('null')).toThrow('isn’t a backup');
    expect(bad({ app: 'other' })).toThrow('isn’t a backup');
    expect(bad({ format: BACKUP_FORMAT + 1 })).toThrow('newer version');
    expect(bad({ entries: undefined })).toThrow('damaged');
    expect(bad({ entries: [{ ...good.entries[0], amount: 'lots' }] })).toThrow('damaged');
    expect(bad({ settings: [] })).toThrow('damaged');
    expect(bad({ accounts: [] })).toThrow('damaged');
  });
  it('changes nothing if a row is refused halfway', async () => {
    const store = await filled();
    const before = await everything(store);
    const file = await store.backup(THU);
    file.entries[0] = { ...file.entries[0], account_id: 'nobody' };
    await expect(store.restore(file)).rejects.toThrow();
    expect(await everything(store)).toEqual(before);
  });
});

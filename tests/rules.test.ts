import { describe, expect, it } from 'vitest';

import { balanceOf } from '../src/rules/balances';
import { DEFAULT_CATEGORIES } from '../src/rules/categories';
import { dayOf, daysLeft, monthOf, sameMonthSoFar, sameWeekSoFar, weekOf } from '../src/rules/dates';
import { byCategory, forecast, headline, split, unusual, usualSpends } from '../src/rules/insights';
import { formatRupees, parseRupees } from '../src/rules/money';
import { limitFor, warningFor, weekStatus } from '../src/rules/week';
import { icici, idfc, income, rs, spend, transfer, wallet } from './helpers';

// 18 to 24 January 2027 is a Monday to Sunday week.
const MON = '2027-01-18', TUE = '2027-01-19', WED = '2027-01-20', THU = '2027-01-21', SUN = '2027-01-24';
const LONG_AGO = '2026-01-01';

describe('money', () => {
  it('reads what was typed', () => {
    expect(parseRupees('80')).toBe(8000);
    expect(parseRupees('12.5')).toBe(1250);
    expect(parseRupees('0.07')).toBe(7);
    expect(parseRupees('₹1,500')).toBe(150_000);
    for (const bad of ['', '.', '1.234', '-5', 'abc']) expect(parseRupees(bad)).toBeNull();
  });
  it('writes it the Indian way', () => {
    expect(formatRupees(rs(1500))).toBe('₹1,500');
    expect(formatRupees(rs(1234567))).toBe('₹12,34,567');
    expect(formatRupees(1250)).toBe('₹12.50');
    expect(formatRupees(-rs(40))).toBe('-₹40');
  });
});

describe('dates', () => {
  it('runs weeks from Monday to Sunday', () => {
    for (const day of [MON, THU, SUN]) expect(weekOf(day)).toEqual({ from: MON, to: SUN });
    expect(weekOf('2027-01-01')).toEqual({ from: '2026-12-28', to: '2027-01-03' });
  });
  it('counts today in the days left', () => {
    expect(daysLeft(weekOf(THU), THU)).toBe(4);
    expect(daysLeft(weekOf(SUN), SUN)).toBe(1);
  });
  it('compares the same point in time', () => {
    expect(sameWeekSoFar(THU)).toEqual({ now: { from: MON, to: THU }, before: { from: '2027-01-11', to: '2027-01-14' } });
    expect(sameMonthSoFar('2027-03-31').before).toEqual({ from: '2027-02-01', to: '2027-02-28' });
    expect(monthOf('2028-02-10').to).toBe('2028-02-29');
  });
  it("uses the phone's own day", () => {
    expect(dayOf(new Date(2027, 0, 21, 0, 30))).toBe(THU);
    expect(dayOf(new Date(2027, 0, 21, 23, 59))).toBe(THU);
  });
});

describe('balances', () => {
  it('moves cash on a withdrawal without losing any', () => {
    const entries = [income(MON, 5000), transfer(MON, 1500, 'i', 'w'), spend(TUE, 80)];
    expect(balanceOf(icici, entries)).toBe(rs(3500));
    expect(balanceOf(wallet, entries)).toBe(rs(1420));
  });
});

describe('weekly limit', () => {
  const week = [spend(MON, 120), spend(TUE, 175), spend(WED, 145), spend(THU, 120)];
  const status = (entries = week, today = THU, startedOn = LONG_AGO) => weekStatus({ today, entries, accounts: [wallet, icici], categories: DEFAULT_CATEGORIES, weeklyLimit: rs(1500), startedOn });

  it('matches the numbers in the design', () => {
    expect(status()).toMatchObject({ spent: rs(560), left: rs(940), perDay: rs(235), leftAtThisPace: rs(520) });
    expect(status().days.map((d) => d.spent / 100)).toEqual([120, 175, 145, 120, 0, 0, 0]);
  });
  it('counts UPI, and tells it apart from cash', () => {
    const s = status([...week, spend(THU, 200, 'food', { accountId: 'i' })]);
    expect(s).toMatchObject({ spent: rs(760), cash: rs(560), left: rs(740) });
    expect(s.days[3]).toEqual({ day: THU, spent: rs(320), cash: rs(120) });
  });
  it('keeps rent, bills and added bills out of the limit', () => {
    const bills = [spend(THU, 4000, 'rent', { accountId: 'i' }), spend(MON, 199, 'recharge'), spend(TUE, 500, 'fun', { billId: 'gym' })];
    expect(status([...week, ...bills])).toMatchObject({ spent: rs(560), bills: rs(4699) });
  });
  it('ignores withdrawals and other weeks', () => {
    const extra = [ transfer(MON, 1500, 'i', 'w'), spend('2027-01-17', 500), spend('2027-01-25', 500)];
    expect(status([...week, ...extra]).spent).toBe(rs(560));
  });
  it('starts fresh on Monday, with nothing carried over', () => {
    expect(status(week, '2027-01-25')).toMatchObject({ limit: rs(1500), spent: 0, left: rs(1500) });
  });
  it('gives the first week only the days left', () => {
    expect(limitFor(MON, rs(1500), THU)).toBe(rs(860));
    expect(limitFor(MON, rs(1500), MON)).toBe(rs(1500));
    expect(limitFor('2027-01-25', rs(1500), THU)).toBe(rs(1500));
    expect(status([spend(THU, 100)], THU, THU)).toMatchObject({ limit: rs(860), left: rs(760), perDay: rs(190), leftAtThisPace: rs(460) });
  });
  it('gives those days back when an earlier spend is added', () => {
    expect(status([spend(TUE, 200), spend(THU, 100)], THU, THU)).toMatchObject({ firstDay: TUE, limit: rs(1290), spent: rs(300), left: rs(990) });
    expect(status([spend('2027-01-10', 200)], THU, THU)).toMatchObject({ firstDay: THU, limit: rs(860), spent: 0 });
  });
  it('never suggests a negative daily amount', () => {
    expect(status([spend(MON, 1700)])).toMatchObject({ left: -rs(200), perDay: 0 });
  });
  it('works on Sunday, the last day', () => {
    expect(status(week, SUN)).toMatchObject({ perDay: rs(940), leftAtThisPace: rs(940) });
  });
  it('warns once at 80% and once at 100%', () => {
    const limit = rs(1500);
    expect(warningFor(rs(1100), rs(1199), limit)).toBeNull();
    expect(warningFor(rs(1100), rs(1200), limit)).toBe(80);
    expect(warningFor(rs(1200), rs(1300), limit)).toBeNull();
    expect(warningFor(rs(1300), rs(1500), limit)).toBe(100);
    expect(warningFor(rs(100), rs(1600), limit)).toBe(100);
    expect(warningFor(rs(1500), rs(1600), limit)).toBeNull();
  });
});

describe('insights', () => {
  it('compares categories and picks the headline', () => {
    const entries = [spend(THU, 290), spend('2027-01-14', 230), spend('2027-01-16', 999), spend(THU, 125, 'travel'), spend('2027-01-12', 145, 'travel')];
    const changes = byCategory(entries, sameWeekSoFar(THU), LONG_AGO);
    expect(changes.map((c) => [c.categoryId, c.change! / 100])).toEqual([['food', 60], ['travel', -20]]);
    expect(headline(changes)?.categoryId).toBe('food');
  });
  it("doesn't compare until there's a full earlier week", () => {
    const changes = byCategory([spend(THU, 290)], sameWeekSoFar(THU), '2027-01-13');
    expect(changes[0].change).toBeNull();
    expect(headline(changes)).toBeNull();
  });
  it('splits needs, wants and savings', () => {
    const entries = [
      income('2027-01-01', 14000), spend('2027-01-02', 8410), spend('2027-01-03', 1440, 'fun', { label: 'want' }),
      transfer('2027-01-04', 1400, 'i', 's'), transfer('2027-01-05', 1500, 'i', 'w'), income('2027-01-06', 40, { source: 'fix' }),
    ];
    const result = split(entries, [wallet, icici, idfc], monthOf(THU));
    expect(result).toEqual({ received: rs(14000), amounts: { need: rs(8410), want: rs(1440), savings: rs(1400) }, percents: { need: 60, want: 10, savings: 10 } });
    expect(split([spend(THU, 80)], [wallet], monthOf(THU)).percents).toBeNull();
  });
  it('takes money back out of savings', () => {
    const entries = [transfer(MON, 1000, 'i', 's'), transfer(TUE, 300, 's', 'i')];
    expect(split(entries, [icici, idfc], monthOf(THU)).amounts.savings).toBe(rs(700));
  });
  it('keeps rent out of the daily pace', () => {
    const entries = [spend('2027-01-01', 4000, 'rent'), spend('2027-01-05', 600, 'bills'), spend(THU, 5250)];
    expect(forecast(entries, DEFAULT_CATEGORIES, THU, LONG_AGO)).toMatchObject({ spent: rs(9850), perDay: rs(250), daysLeft: 10, toGo: rs(2500), total: rs(12350) });
  });
  it("adds last month's rent if it isn't paid yet", () => {
    const entries = [spend('2027-01-03', 4000, 'rent'), spend('2027-02-01', 100)];
    expect(forecast(entries, DEFAULT_CATEGORIES, '2027-02-01', LONG_AGO)).toMatchObject({ fixedDue: rs(4000), toGo: rs(6700), total: rs(6800) });
  });
  it('flags only spending that is well above normal', () => {
    const weeks = ['2026-12-22', '2026-12-29', '2027-01-05', '2027-01-12'].map((day) => spend(day, 300));
    expect(unusual([...weeks, spend(TUE, 460)], DEFAULT_CATEGORIES, THU, LONG_AGO)).toEqual([{ categoryId: 'food', now: rs(460), usual: rs(300) }]);
    expect(unusual([...weeks, spend(TUE, 440)], DEFAULT_CATEGORIES, THU, LONG_AGO)).toEqual([]);
    expect(unusual([...weeks, spend(TUE, 900)], DEFAULT_CATEGORIES, THU, '2027-01-10')).toEqual([]);
  });
  it('suggests spends logged at least 3 times', () => {
    const bus = [MON, TUE, WED].map((day) => spend(day, 25, 'travel', { name: 'Bus' }));
    const tea = [MON, TUE].map((day) => spend(day, 15, 'tea', { name: 'Tea' }));
    expect(usualSpends([...bus, ...tea], THU)).toEqual([{ name: 'Bus', amount: rs(25), categoryId: 'travel', accountId: 'w', label: 'need' }]);
  });
});

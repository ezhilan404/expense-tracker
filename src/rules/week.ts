import { addDays, daysLeft, inRange, weekOf, type Day, type Range } from './dates';
import type { Paise } from './money';
import { isSpending, spending, type Account, type Category, type Entry } from './types';

/**
 * Everyday spending is what the weekly limit is about: food, travel, fun and so on, in cash or by UPI.
 * Rent, bills, recharges and subscriptions are left out, or the week they're paid would always look bad.
 */
export function everydaySpends(entries: Entry[], categories: Category[]): Entry[] {
  const fixed = new Set(categories.filter((c) => c.isFixed).map((c) => c.id));
  return entries.filter((e) => isSpending(e) && e.billId === null && !fixed.has(e.categoryId ?? ''));
}

export type WeekStatus = {
  week: Range;
  /** The first day that counts: Monday, or later in the week the app was set up. */
  firstDay: Day;
  limit: Paise;
  spent: Paise;
  /** Can go below zero when the limit is passed. */
  left: Paise;
  /** What can be spent each day till Sunday, including today. */
  perDay: Paise;
  /** Spent on each day, Monday to Sunday, and how much of it was cash. The rest was UPI. */
  days: { day: Day; spent: Paise; cash: Paise }[];
  cash: Paise;
  /** Rent, bills and similar paid this week. Not part of anything above. */
  bills: Paise;
  /** Expected to be left on Sunday at this week's pace. */
  leftAtThisPace: Paise;
};

/**
 * The limit is the same every week. The very first week only gets the days that are left,
 * rounded to the nearest ₹10: starting on a Thursday with ₹1,500 gives ₹860.
 */
export function limitFor(weekStart: Day, weeklyLimit: Paise, startedOn: Day): Paise {
  const week = weekOf(weekStart);
  if (!inRange(startedOn, week) || startedOn === week.from) return weeklyLimit;
  return Math.round((weeklyLimit * daysLeft(week, startedOn)) / 7 / 1000) * 1000;
}

export function weekStatus(input: {
  today: Day;
  entries: Entry[];
  accounts: Account[];
  categories: Category[];
  weeklyLimit: Paise;
  startedOn: Day;
}): WeekStatus {
  const { today, entries, accounts, categories, weeklyLimit, startedOn } = input;
  const week = weekOf(today);
  const cash = new Set(accounts.filter((a) => a.kind === 'cash').map((a) => a.id));
  const total = (list: Entry[]) => list.reduce((sum, e) => sum + spending(e), 0);
  const all = entries.filter((e) => isSpending(e) && inRange(e.day, week));
  const spends = everydaySpends(all, categories);

  const days = Array.from({ length: 7 }, (_, i) => {
    const day = addDays(week.from, i);
    const own = spends.filter((e) => e.day === day);
    return { day, spent: total(own), cash: total(own.filter((e) => cash.has(e.accountId))) };
  });
  // Adding a spend from before the app was set up brings those days back into the first week.
  const earliest = days.find((d) => d.spent > 0)?.day ?? startedOn;
  const start = earliest < startedOn ? earliest : startedOn;
  const firstDay = start > week.from ? start : week.from;
  const limit = limitFor(week.from, weeklyLimit, start);
  const spent = days.reduce((sum, d) => sum + d.spent, 0);
  const left = limit - spent;
  const remaining = daysLeft(week, today);

  // The pace only counts days since the app was in use.
  const daysUsed = Math.max(1, daysLeft({ from: firstDay, to: today }, firstDay));

  return {
    week,
    firstDay,
    limit,
    spent,
    left,
    perDay: Math.max(0, Math.floor(left / remaining / 100) * 100),
    days,
    cash: days.reduce((sum, d) => sum + d.cash, 0),
    bills: total(all) - spent,
    leftAtThisPace: Math.round(left - (spent / daysUsed) * (remaining - 1)),
  };
}

/** Which warning a new spend sets off. Each fires once, at the moment its line is crossed. */
export function warningFor(spentBefore: Paise, spentAfter: Paise, limit: Paise): 80 | 100 | null {
  const crossed = (percent: number) => spentBefore * 100 < limit * percent && spentAfter * 100 >= limit * percent;
  if (limit <= 0) return null;
  if (crossed(100)) return 100;
  return crossed(80) ? 80 : null;
}

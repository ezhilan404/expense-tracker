import { addDays, daysLeft, inRange, weekOf, type Day, type Range } from './dates';
import type { Paise } from './money';
import type { Account, Entry } from './types';

export type WeekStatus = {
  week: Range;
  limit: Paise;
  spent: Paise;
  /** Can go below zero when the limit is passed. */
  left: Paise;
  /** What can be spent each day till Sunday, including today. */
  perDay: Paise;
  /** Cash spent on each day, Monday to Sunday. */
  days: { day: Day; spent: Paise }[];
  /** Expected cash left on Sunday at this week's pace. */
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
  weeklyLimit: Paise;
  startedOn: Day;
}): WeekStatus {
  const { today, entries, accounts, weeklyLimit, startedOn } = input;
  const week = weekOf(today);
  const cash = new Set(accounts.filter((a) => a.kind === 'cash').map((a) => a.id));
  const spends = entries.filter((e) => e.type === 'spend' && cash.has(e.accountId) && inRange(e.day, week));

  const days = Array.from({ length: 7 }, (_, i) => {
    const day = addDays(week.from, i);
    return { day, spent: spends.reduce((sum, e) => (e.day === day ? sum + e.amount : sum), 0) };
  });
  const limit = limitFor(week.from, weeklyLimit, startedOn);
  const spent = days.reduce((sum, d) => sum + d.spent, 0);
  const left = limit - spent;
  const remaining = daysLeft(week, today);

  // The pace only counts days since the app was in use.
  const firstDay = startedOn > week.from ? startedOn : week.from;
  const daysUsed = Math.max(1, daysLeft({ from: firstDay, to: today }, firstDay));

  return {
    week,
    limit,
    spent,
    left,
    perDay: Math.max(0, Math.floor(left / remaining / 100) * 100),
    days,
    leftAtThisPace: Math.round(left - (spent / daysUsed) * (remaining - 1)),
  };
}

/** Which cash warning a new spend sets off. Each fires once, at the moment its line is crossed. */
export function warningFor(spentBefore: Paise, spentAfter: Paise, limit: Paise): 80 | 100 | null {
  const crossed = (percent: number) => spentBefore * 100 < limit * percent && spentAfter * 100 >= limit * percent;
  if (limit <= 0) return null;
  if (crossed(100)) return 100;
  return crossed(80) ? 80 : null;
}

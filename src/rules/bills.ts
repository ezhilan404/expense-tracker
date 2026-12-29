import { addDays, inRange, monthOf, type Day } from './dates';
import type { Paise } from './money';
import { isSpending, spending, type Category, type Entry } from './types';
import { everydaySpends } from './week';

/** 28 and 84 days are how most phone recharges run. */
export type Every = 'month' | '28' | '84' | 'year';

export type Bill = {
  id: string;
  name: string;
  amount: Paise;
  /** Electricity and similar: the amount is asked for each time, and `amount` is only a guess. */
  amountChanges: boolean;
  categoryId: string;
  accountId: string;
  every: Every;
  /** The next day it has to be paid. */
  due: Day;
  /** The day of the month it belongs to, so a bill on the 31st goes back to the 31st after February. */
  anchor: number;
};

/** The due date after this one. A recharge paid late runs from the day it was paid. */
export function nextDue(bill: Pick<Bill, 'every' | 'due' | 'anchor'>, paidOn: Day): Day {
  const { every, due, anchor } = bill;
  if (every === '28' || every === '84') return addDays(paidOn > due ? paidOn : due, Number(every));
  const [y, m] = due.split('-').map(Number);
  const month = every === 'year' ? new Date(Date.UTC(y + 1, m - 1, 1)) : new Date(Date.UTC(y, m, 1));
  const { to } = monthOf(month.toISOString().slice(0, 10));
  return `${to.slice(0, 8)}${String(Math.min(anchor, Number(to.slice(8)))).padStart(2, '0')}`;
}

/** What still has to be paid up to a day, overdue bills included. A 28-day bill can fall due twice. */
export function stillToPay(bills: Bill[], until: Day): Paise {
  let total = 0;
  for (const bill of bills) {
    for (let due = bill.due; due <= until; due = nextDue({ ...bill, due }, due)) total += bill.amount;
  }
  return total;
}

export function billsThisMonth(bills: Bill[], entries: Entry[], today: Day): { toPay: Paise; paid: Paise } {
  const month = monthOf(today);
  const paid = entries.reduce((sum, e) => (e.billId && inRange(e.day, month) ? sum + e.amount : sum), 0);
  return { toPay: stillToPay(bills, month.to), paid };
}

/** Bills that need attention now: due tomorrow, today or already late. */
export const dueSoon = (bills: Bill[], today: Day) => bills.filter((b) => b.due <= addDays(today, 1));

/** Spending on each day of this week and this month, for the home screen widget. */
export function spentByDay(entries: Entry[], categories: Category[], from: Day): { everyday: Record<Day, Paise>; bills: Record<Day, Paise> } {
  const recent = entries.filter((e) => isSpending(e) && e.day >= from);
  const everyday = new Set(everydaySpends(recent, categories));
  const days = { everyday: {} as Record<Day, Paise>, bills: {} as Record<Day, Paise> };
  for (const e of recent) {
    const list = everyday.has(e) ? days.everyday : days.bills;
    list[e.day] = (list[e.day] ?? 0) + spending(e);
  }
  return days;
}

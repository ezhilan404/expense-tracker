import { stillToPay, type Bill } from './bills';
import { addDays, daysBetween, inRange, monthOf, weekOf, type Comparison, type Day, type Range } from './dates';
import type { Paise } from './money';
import { isSpending, spending, type Account, type Category, type Entry, type Label } from './types';

const total = (entries: Entry[]) => entries.reduce((sum, e) => sum + spending(e), 0);
const spendsIn = (entries: Entry[], range: Range) => entries.filter((e) => isSpending(e) && inRange(e.day, range));

export type CategoryChange = {
  categoryId: string;
  now: Paise;
  before: Paise;
  /** Null when there's no full earlier period to compare with. */
  change: Paise | null;
};

/** Categories from biggest to smallest, compared with the same point of the earlier period. */
export function byCategory(entries: Entry[], { now, before }: Comparison, startedOn: Day): CategoryChange[] {
  const canCompare = startedOn <= before.from;
  const sums = new Map<string, { now: Paise; before: Paise }>();
  const add = (range: Range, key: 'now' | 'before') => {
    for (const e of spendsIn(entries, range)) {
      const id = e.categoryId ?? 'none';
      const row = sums.get(id) ?? { now: 0, before: 0 };
      row[key] += spending(e);
      sums.set(id, row);
    }
  };
  add(now, 'now');
  if (canCompare) add(before, 'before');
  return [...sums]
    .filter(([, s]) => s.now !== 0 || s.before !== 0)
    .map(([categoryId, s]) => ({ categoryId, ...s, change: canCompare ? s.now - s.before : null }))
    .sort((a, b) => b.now - a.now || b.before - a.before);
}

/** The change worth a sentence at the top: the biggest rise, or the biggest drop if nothing rose. */
export function headline(changes: CategoryChange[]): CategoryChange | null {
  const known = changes.filter((c) => c.change);
  const rises = known.filter((c) => c.change! > 0);
  const pool = rises.length ? rises : known;
  return pool.reduce<CategoryChange | null>((top, c) => (!top || Math.abs(c.change!) > Math.abs(top.change!) ? c : top), null);
}

export type Split = { received: Paise; amounts: Record<Label, Paise>; percents: Record<Label, number> | null };

/** Needs, wants and savings against the money received that month. */
export function split(entries: Entry[], accounts: Account[], range: Range): Split {
  const savingsAccounts = new Set(accounts.filter((a) => a.isSavings).map((a) => a.id));
  const inside = entries.filter((e) => inRange(e.day, range));
  const amounts: Record<Label, Paise> = { need: 0, want: 0, savings: 0 };
  for (const e of inside) {
    if (e.label) amounts[e.label] += spending(e);
    if (e.type !== 'transfer') continue;
    if (e.toAccountId && savingsAccounts.has(e.toAccountId) && !savingsAccounts.has(e.accountId)) amounts.savings += e.amount;
    if (savingsAccounts.has(e.accountId) && !(e.toAccountId && savingsAccounts.has(e.toAccountId))) amounts.savings -= e.amount;
  }
  // Extra cash found while fixing a balance isn't money that came in.
  const received = inside.reduce((sum, e) => (e.type === 'income' && e.source !== 'fix' ? sum + e.amount : sum), 0);
  const percent = (label: Label) => Math.round((amounts[label] / received) * 100);
  return {
    received,
    amounts,
    percents: received > 0 ? { need: percent('need'), want: percent('want'), savings: percent('savings') } : null,
  };
}

export type Forecast = { spent: Paise; toGo: Paise; total: Paise; perDay: Paise; daysLeft: number; fixedDue: Paise };

/**
 * What the month will probably come to. Rent, bills and similar are kept out of the daily pace.
 * Bills you've added count at their real dates. For other rent and bill spending, what was paid
 * last month but not yet this month is added once.
 */
export function forecast(entries: Entry[], categories: Category[], today: Day, startedOn: Day, bills: Bill[] = []): Forecast {
  const month = monthOf(today);
  const fixed = new Set(categories.filter((c) => c.isFixed).map((c) => c.id));
  const isFixed = (e: Entry) => e.billId !== null || (e.categoryId !== null && fixed.has(e.categoryId));
  const soFar = spendsIn(entries, { from: month.from, to: today });

  const everyday = soFar.filter((e) => !isFixed(e));
  const start = everyday.reduce((first, e) => (e.day < first ? e.day : first), startedOn);
  const firstDay = start > month.from ? start : month.from;
  const daysUsed = Math.max(1, daysBetween(firstDay, today) + 1);
  const daysToGo = daysBetween(today, month.to);
  const perDay = Math.max(0, Math.round(total(everyday) / daysUsed));

  const known = new Set([...soFar.filter(isFixed), ...bills].map((e) => e.categoryId));
  const lastMonth = spendsIn(entries, monthOf(addDays(month.from, -1)));
  const guessed = total(lastMonth.filter((e) => e.billId === null && isFixed(e) && !known.has(e.categoryId)));
  const fixedDue = guessed + stillToPay(bills, month.to);

  const spent = total(soFar);
  const toGo = perDay * daysToGo + fixedDue;
  return { spent, toGo, total: spent + toGo, perDay, daysLeft: daysToGo, fixedDue };
}

/**
 * Categories running well above normal this week: at least 1.5 times the average
 * of the last 4 full weeks, and at least ₹100 more. Needs 4 weeks of history.
 */
export function unusual(entries: Entry[], categories: Category[], today: Day, startedOn: Day): { categoryId: string; now: Paise; usual: Paise }[] {
  const { from } = weekOf(today);
  const past: Range = { from: addDays(from, -28), to: addDays(from, -1) };
  if (startedOn > past.from) return [];
  return categories
    .filter((c) => !c.isFixed)
    .map((c) => {
      // A monthly bill always looks unusual in the week it's paid.
      const own = entries.filter((e) => e.categoryId === c.id && e.billId === null);
      return { categoryId: c.id, now: total(spendsIn(own, { from, to: today })), usual: Math.round(total(spendsIn(own, past)) / 4) };
    })
    .filter((c) => c.now >= c.usual * 1.5 && c.now - c.usual >= 10_000);
}

export type Usual = Pick<Entry, 'name' | 'amount' | 'categoryId' | 'accountId' | 'label'>;

/** One-tap shortcuts: the spends logged most often in the last 60 days, at least 3 times each. */
export function usualSpends(entries: Entry[], today: Day, count = 3): Usual[] {
  const recent = spendsIn(entries, { from: addDays(today, -59), to: today }).filter((e) => e.type === 'spend' && e.source === 'manual' && e.name && e.billId === null);
  const groups = new Map<string, { entry: Entry; times: number }>();
  for (const e of recent) {
    const key = [e.name.trim().toLowerCase(), e.amount, e.categoryId, e.accountId].join('|');
    const group = groups.get(key);
    if (!group) groups.set(key, { entry: e, times: 1 });
    else {
      group.times += 1;
      if (e.day >= group.entry.day) group.entry = e;
    }
  }
  return [...groups.values()]
    .filter((g) => g.times >= 3)
    .sort((a, b) => b.times - a.times || b.entry.day.localeCompare(a.entry.day))
    .slice(0, count)
    .map(({ entry: { name, amount, categoryId, accountId, label } }) => ({ name, amount, categoryId, accountId, label }));
}

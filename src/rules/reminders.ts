import type { Bill } from './bills';
import { UNLOGGED } from './categories';
import { addDays, daysBetween, weekOf, type Day } from './dates';
import { byCategory, unusual } from './insights';
import { formatRupees, type Paise } from './money';
import type { Account, Category, Entry } from './types';
import { everydaySpends, warningFor, weekStatus } from './week';

/** What a notification needs to know. The app's data fits this as it is. */
export type Facts = {
  entries: Entry[];
  accounts: Account[];
  categories: Category[];
  bills: Bill[];
  settings: {
    weeklyLimit: Paise;
    startedOn: Day | null;
    notifyCashLimit: boolean;
    notifyWeeklySummary: boolean;
    notifyUnusual: boolean;
    notifyEvening: boolean;
    notifyBackup: boolean;
    notifyBills: boolean;
    lastBackupOn: Day | null;
  };
};

export type Message = { title: string; body: string; opens: '/' | '/insights' | '/settings' | '/bills' };
export type Planned = Message & { id: string; day: Day; hour: number; minute: number };

const rupees = (p: Paise) => formatRupees(Math.round(p / 100) * 100);

/** Warnings set off by the change that was just made. Each fires once, when its line is crossed. */
export function warningsAfter(before: Facts, after: Facts, today: Day): Message[] {
  const { startedOn, weeklyLimit } = after.settings;
  // A new limit or a restored backup changes the numbers too, but nothing was spent.
  const oneEntry = Math.abs(after.entries.length - before.entries.length) <= 1;
  if (!startedOn || startedOn !== before.settings.startedOn || weeklyLimit !== before.settings.weeklyLimit || !oneEntry) return [];
  const messages: Message[] = [];

  if (after.settings.notifyCashLimit) {
    const status = (f: Facts) => weekStatus({ today, entries: f.entries, accounts: f.accounts, categories: f.categories, weeklyLimit, startedOn });
    const now = status(after);
    const warning = warningFor(status(before).spent, now.spent, now.limit);
    if (warning === 80) {
      const lastDay = now.week.to === today;
      messages.push({ title: 'Most of this week’s limit is spent', body: `${rupees(now.left)} left till ${lastDay ? 'tonight' : `Sunday, about ${rupees(now.perDay)} a day`}.`, opens: '/' });
    }
    if (warning === 100) {
      messages.push({ title: 'You’ve reached this week’s limit', body: `${rupees(now.spent)} spent of ${rupees(now.limit)}. It starts fresh on Monday.`, opens: '/' });
    }
  }

  if (after.settings.notifyUnusual) {
    const high = (f: Facts) => unusual(f.entries, f.categories, today, startedOn);
    const known = new Set(high(before).map((u) => u.categoryId));
    for (const u of high(after)) {
      if (known.has(u.categoryId) || u.categoryId === UNLOGGED) continue;
      const name = after.categories.find((c) => c.id === u.categoryId)?.name ?? 'Spending';
      messages.push({ title: `${name} is higher than usual`, body: u.usual ? `${rupees(u.now)} so far this week. You usually spend about ${rupees(u.usual)}.` : `${rupees(u.now)} so far this week. You don’t usually spend on this.`, opens: '/insights' });
    }
  }
  return messages;
}

const EVENINGS = 14;
const SUNDAYS = 4;

/**
 * Everything to schedule from today on. It's planned again after every change and every time the app
 * opens, so the numbers are never old. Later Sundays get a general message, because nothing is known yet.
 */
export function plan(facts: Facts, today: Day): Planned[] {
  const { settings, entries, accounts, categories, bills } = facts;
  const startedOn = settings.startedOn;
  if (!startedOn) return [];
  const planned: Planned[] = [];

  for (let i = 0; i < SUNDAYS; i++) {
    const week = weekOf(addDays(today, i * 7));
    const backedUp = settings.lastBackupOn;
    const backupDue = settings.notifyBackup && (!backedUp || backedUp < week.from);
    const backupText = backedUp ? `Your last backup is ${daysBetween(backedUp, week.to)} days old.` : 'You haven’t made a backup yet.';
    const slot = { day: week.to, hour: 20, minute: 0 };

    if (settings.notifyWeeklySummary) {
      let title = 'Your week is ready';
      let body = 'See what you spent and where it went.';
      if (i === 0) {
        const status = weekStatus({ today, entries, accounts, categories, weeklyLimit: settings.weeklyLimit, startedOn });
        const bills = status.bills ? ` You also paid ${rupees(status.bills)} in bills.` : '';
        if (status.spent) {
          const top = byCategory(everydaySpends(entries, categories), { now: week, before: week }, startedOn)[0];
          const name = categories.find((c) => c.id === top.categoryId)?.name ?? 'Other';
          title = `You spent ${rupees(status.spent)} this week`;
          body = `${status.left >= 0 ? `${rupees(status.left)} under` : `${rupees(-status.left)} over`} your limit. Most went on ${name}, ${rupees(top.now)}.${bills}`;
        } else if (status.bills) {
          title = 'Only bills this week';
          body = `${rupees(status.bills)} paid. If you spent on anything else, add it so your numbers stay right.`;
        } else {
          title = 'Nothing logged this week';
          body = 'Add anything you remember, so your numbers stay right.';
        }
      }
      planned.push({ id: `week-${i}`, ...slot, title, body: backupDue ? `${body} ${backupText}` : body, opens: '/insights' });
    } else if (backupDue) {
      planned.push({ id: `backup-${i}`, ...slot, title: 'Time to back up', body: `${backupText} It takes one tap in Settings.`, opens: '/settings' });
    }
  }

  if (settings.notifyBills) {
    for (const bill of bills) {
      const account = accounts.find((a) => a.id === bill.accountId);
      const from = account?.kind === 'cash' ? 'in cash' : `from ${account?.name ?? 'your bank'}`;
      const body = `${bill.amountChanges ? 'About ' : ''}${rupees(bill.amount)} ${from}. Tap when it’s paid.`;
      const slot = { hour: 10, minute: 0, body, opens: '/bills' as const };
      planned.push({ id: `bill-${bill.id}-before`, day: addDays(bill.due, -1), title: `${bill.name} is due tomorrow`, ...slot });
      planned.push({ id: `bill-${bill.id}-day`, day: bill.due, title: `${bill.name} is due today`, ...slot });
    }
  }

  if (settings.notifyEvening) {
    const logged = new Set(entries.filter((e) => e.source === 'manual').map((e) => e.day));
    for (let i = 0; i < EVENINGS; i++) {
      const day = addDays(today, i);
      if (!logged.has(day)) planned.push({ id: `evening-${i}`, day, hour: 21, minute: 30, title: 'Nothing logged today', body: 'Spent anything? Add it while you remember.', opens: '/' });
    }
  }
  return planned;
}

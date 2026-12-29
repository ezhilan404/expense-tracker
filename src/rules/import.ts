import { nextDue, type Bill } from './bills';
import { addDays, daysBetween, type Day } from './dates';
import type { Paise } from './money';
import type { StatementRow } from './statement';
import type { Account, Category, Entry, Label } from './types';

/** What one payment in the statement turns into. */
export type Choice =
  | { kind: 'spend'; categoryId: string; label: Label }
  | { kind: 'bill'; billId: string }
  | { kind: 'income' }
  /** Someone paying back their share. It lowers spending. */
  | { kind: 'refund'; categoryId: string; label: Label }
  | { kind: 'transfer'; accountId: string }
  | { kind: 'skip' };

/** What was chosen for a payee before. */
export type Payee = { key: string; choice: Extract<Choice, { kind: 'spend' | 'bill' | 'transfer' }> };

export type ImportItem = {
  row: StatementRow;
  /** Who was paid, as shown and saved. */
  name: string;
  payeeKey: string;
  /** new: not in the app. same: looks like `match`, typed in earlier. done: imported or left out before. */
  status: 'new' | 'same' | 'done';
  match: Entry | null;
  /** Null until you decide. */
  choice: Choice | null;
};

type Kind = 'cash' | 'mandate' | 'other';

/** Finds the payee in the bank's description. Banks cut names short, so the UPI ID helps tell people apart. */
export function readPayee(text: string): { name: string; key: string; kind: Kind } {
  const clean = text.replace(/\s+/g, ' ').trim();
  const upi = /UPI[/-]([^/@]+?)[/-]([^/\s]+@[a-z0-9]+)/i.exec(clean);
  const card = /(?:^|\s)(?:VSI|VPS|IPS|POS)[/ ]([^/]+)/.exec(clean);
  const isCash = !upi && (/(?:^|\s)(?:ATM|NFS|VAT|MAT|CCWD|EAW|NWD|ATW)[/ -]/.test(clean) || /cash (?:wdl|withdrawal)/i.test(clean));
  if (isCash) return { name: 'Cash withdrawal', key: 'cash', kind: 'cash' };
  const raw = (upi?.[1] ?? card?.[1] ?? clean.split('/').slice(0, 2).join(' ')).trim().slice(0, 40);
  const name = raw === raw.toUpperCase() ? raw.toLowerCase().replace(/(^|[\s.])([a-z])/g, (_, gap, c) => gap + c.toUpperCase()) : raw;
  const key = `${raw.toLowerCase()}|${upi?.[2].toLowerCase() ?? ''}`;
  return { name: name || 'Payment', key, kind: /mandate|subscripti|autopay/i.test(clean) ? 'mandate' : 'other' };
}

/** Well-known names and plain words. Only a first guess: what you pick for a payee always wins. */
const GUESSES: [RegExp, string][] = [
  [/airtel|\bjio\b|vodafone|\bvi\b|bsnl/, 'recharge'],
  [/openai|anthropic|claude|spotify|netflix|google pla|google one|youtube|hotstar/, 'subscriptions'],
  [/blinkit|zepto|instamart|bigbasket|super ?m|grocer|provision/, 'groceries'],
  [/swiggy|zomato|hotel|restaur|burger|pizza|food|biryani|kitchen|\bmess\b/, 'food'],
  [/\btea\b|chai|cafe|coffee|bakery|juice|ice cream/, 'tea'],
  [/uber|\bola\b|rapido|irctc|metro|redbus/, 'travel'],
  [/petrol|fuel|filling|indian ?oil|bharat pet|hindustan pet|\bhp ?cl\b/, 'fuel'],
  [/amazon|flipkart|myntra|ajio|meesho/, 'shopping'],
  [/pharma|medical|clinic|hospital|apollo/, 'health'],
  [/bookmyshow|cinema|\bpvr\b|\binox\b/, 'fun'],
];

function guess(name: string, categories: Category[]): Choice | null {
  const id = GUESSES.find(([words]) => words.test(name.toLowerCase()))?.[1];
  const category = categories.find((c) => c.id === id);
  return category ? { kind: 'spend', categoryId: category.id, label: category.label } : null;
}

/** How far from its due date a payment can be and still be that bill. */
const BILL_DAYS = 10;

/** The bill this payment probably pays: the same payee as before, a matching name, or the exact amount. */
function findBill(row: StatementRow, name: string, remembered: Choice | undefined, bills: Bill[]): Bill | undefined {
  const near = bills.filter((b) => Math.abs(daysBetween(b.due, row.day)) <= BILL_DAYS);
  const words = (s: string) => s.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length > 2);
  const named = near.filter((b) => words(b.name).some((w) => words(name).some((n) => n.startsWith(w) || w.startsWith(n))));
  return (
    near.find((b) => remembered?.kind === 'bill' && remembered.billId === b.id) ??
    named.find((b) => b.amount === row.amount) ??
    named.find((b) => b.amountChanges) ??
    near.find((b) => !b.amountChanges && b.amount === row.amount && b.amount >= 10_000)
  );
}

/** What an entry did to this account: positive is money in. */
const effect = (e: Entry, accountId: string): Paise => {
  if (e.type === 'transfer') return e.toAccountId === accountId ? e.amount : e.accountId === accountId ? -e.amount : 0;
  if (e.accountId !== accountId) return 0;
  return e.type === 'spend' ? -e.amount : e.amount;
};

/**
 * Compares a statement with what's already in the app. `early` counts payments from before the
 * account's starting balance, which already includes them.
 */
export function planImport(input: {
  rows: StatementRow[];
  account: Account;
  accounts: Account[];
  entries: Entry[];
  categories: Category[];
  bills: Bill[];
  payees: Payee[];
  leftOut: string[];
}): { items: ImportItem[]; early: number } {
  const { rows, account, accounts, entries, categories, payees } = input;
  const usable = rows.filter((r) => !account.openedOn || r.day >= account.openedOn);
  const imported = new Set(entries.map((e) => e.importRef).filter(Boolean));
  const leftOut = new Set(input.leftOut);
  const typed = entries.filter((e) => !e.importRef && effect(e, account.id) !== 0);
  const wallet = accounts.find((a) => a.kind === 'cash');
  const signed = (r: StatementRow) => (r.direction === 'out' ? -r.amount : r.amount);

  // The closest day wins, so two equal payments on neighbouring days are paired correctly.
  const matches = new Map<string, Entry>();
  const used = new Set<string>();
  for (const gap of [0, 1, 2, 3]) {
    for (const row of usable) {
      if (imported.has(row.ref) || leftOut.has(row.ref) || matches.has(row.ref)) continue;
      // A bill is often marked as paid a few days late.
      const match = typed.find((e) => !used.has(e.id) && effect(e, account.id) === signed(row) && Math.abs(daysBetween(e.day, row.day)) === gap && (gap <= 1 || e.billId !== null));
      if (match) {
        used.add(match.id);
        matches.set(row.ref, match);
      }
    }
  }

  let bills = input.bills.filter((b) => b.accountId === account.id);
  const items = usable.map((row): ImportItem => {
    const payee = readPayee(row.text);
    const item = { row, name: payee.name, payeeKey: payee.key, match: matches.get(row.ref) ?? null };
    if (imported.has(row.ref) || leftOut.has(row.ref)) return { ...item, status: 'done', choice: null };
    const status = item.match ? 'same' : 'new';
    // Money in is always asked about: it could be pocket money or a friend paying you back.
    if (row.direction === 'in') return { ...item, status, choice: null };
    if (payee.kind === 'cash') return { ...item, status, choice: wallet ? { kind: 'transfer', accountId: wallet.id } : null };

    const shortKey = payee.key.split('|')[0];
    const remembered = (payees.find((p) => p.key === payee.key) ?? payees.find((p) => p.key.split('|')[0] === shortKey))?.choice;
    if (status === 'new') {
      const bill = findBill(row, payee.name, remembered, bills);
      if (bill) {
        // The next payment to the same payee must not pay next month's bill.
        bills = bills.map((b) => (b.id === bill.id ? { ...b, due: nextDue(b, row.day) } : b));
        return { ...item, status, choice: { kind: 'bill', billId: bill.id } };
      }
    }
    if (remembered?.kind === 'spend' && categories.some((c) => c.id === remembered.categoryId)) return { ...item, status, choice: remembered };
    if (remembered?.kind === 'transfer' && accounts.some((a) => a.id === remembered.accountId)) return { ...item, status, choice: remembered };
    const subscription = payee.kind === 'mandate' ? categories.find((c) => c.id === 'subscriptions') : undefined;
    // An automatic payment could also be an SIP, so an unknown one is left for you.
    return { ...item, status, choice: guess(payee.name, categories) ?? (subscription && /google|play/i.test(payee.name) ? { kind: 'spend', categoryId: subscription.id, label: subscription.label } : null) };
  });
  return { items, early: rows.length - usable.length };
}

export type Check = {
  /** The bank's balance after the last payment in the statement, and the app's for the same moment. */
  bank: Paise;
  app: Paise;
  /** In the app but not in the statement. */
  extra: Entry[];
};

/** After an import: does the app agree with the bank? */
export function checkAgainst(rows: StatementRow[], account: Account, entries: Entry[]): Check {
  const last = rows[rows.length - 1];
  const from = account.openedOn && account.openedOn > rows[0].day ? account.openedOn : rows[0].day;
  const refs = new Set(rows.map((r) => r.ref));
  const mine = entries.filter((e) => effect(e, account.id) !== 0 && (!account.openedOn || e.day >= account.openedOn));
  // Something typed on the statement's last day may have been paid after the statement was made.
  const counted = mine.filter((e) => e.day < last.day || (e.day === last.day && !!e.importRef && refs.has(e.importRef)));
  const extra = counted.filter((e) => e.day >= from && (!e.importRef || !refs.has(e.importRef)) && e.source !== 'fix');
  return { bank: last.balance, app: counted.reduce((sum, e) => sum + effect(e, account.id), account.opening), extra };
}

/** Bills on this account that a payment could be for. */
export const billsNear = (bills: Bill[], accountId: string, day: Day) => bills.filter((b) => b.accountId === accountId && b.due >= addDays(day, -45) && b.due <= addDays(day, 45));

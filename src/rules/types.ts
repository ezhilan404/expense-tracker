import type { Day } from './dates';
import type { Paise } from './money';

export type AccountKind = 'cash' | 'bank';

export type Account = {
  id: string;
  name: string;
  kind: AccountKind;
  color: string;
  /** Money moved into a savings account counts towards Savings. */
  isSavings: boolean;
  opening: Paise;
  /** The day the opening balance was entered. Anything dated before it is already part of that balance. */
  openedOn: Day | null;
  checkedOn: Day | null;
};

/** Need, Want or Savings. */
export type Label = 'need' | 'want' | 'savings';

/**
 * Every entry is exactly one of four things. A withdrawal is a transfer, not a spend,
 * so the same money is never counted twice. A refund is someone paying back their share.
 */
export type EntryType = 'spend' | 'refund' | 'income' | 'transfer';

export type Entry = {
  id: string;
  type: EntryType;
  amount: Paise;
  day: Day;
  accountId: string;
  /** Only for transfers. */
  toAccountId: string | null;
  /** Only for spends and refunds. */
  categoryId: string | null;
  label: Label | null;
  name: string;
  /** manual: typed in. import: from a statement. fix: the gap found when a balance was corrected. */
  source: 'manual' | 'import' | 'fix';
  /** The bill this spend paid. */
  billId: string | null;
  /** The payment in the bank's statement that this is, if it's been matched to one. */
  importRef: string | null;
};

export type Category = {
  id: string;
  name: string;
  icon: string;
  label: Label;
  /** Rent, bills and similar: left out of the daily pace in the forecast. */
  isFixed: boolean;
  position: number;
};

/** What an entry adds to spending. A friend paying you back takes some off. */
export const spending = (e: Pick<Entry, 'type' | 'amount'>): Paise => (e.type === 'spend' ? e.amount : e.type === 'refund' ? -e.amount : 0);
export const isSpending = (e: Pick<Entry, 'type'>) => e.type === 'spend' || e.type === 'refund';

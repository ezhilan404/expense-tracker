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
 * Every entry is exactly one of three things. A withdrawal is a transfer, not a spend,
 * so the same money is never counted twice.
 */
export type EntryType = 'spend' | 'income' | 'transfer';

export type Entry = {
  id: string;
  type: EntryType;
  amount: Paise;
  day: Day;
  accountId: string;
  /** Only for transfers. */
  toAccountId: string | null;
  /** Only for spends. */
  categoryId: string | null;
  label: Label | null;
  name: string;
  /** manual: typed in. import: from a statement. fix: the gap found when a balance was corrected. */
  source: 'manual' | 'import' | 'fix';
  /** The bill this spend paid. */
  billId: string | null;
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

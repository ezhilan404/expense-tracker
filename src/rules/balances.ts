import type { Paise } from './money';
import type { Account, Entry } from './types';

export function balanceOf(account: Account, entries: Entry[]): Paise {
  return entries.reduce((sum, e) => {
    if (account.openedOn && e.day < account.openedOn) return sum;
    if (e.type === 'income' || e.type === 'refund') return e.accountId === account.id ? sum + e.amount : sum;
    if (e.accountId === account.id) sum -= e.amount;
    if (e.type === 'transfer' && e.toAccountId === account.id) sum += e.amount;
    return sum;
  }, account.opening);
}

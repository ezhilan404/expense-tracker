import type { Category } from './types';

/** Unlogged is created by fixing a balance. It isn't offered on the Add spend screen. */
export const UNLOGGED = 'unlogged';

const row = (id: string, name: string, label: Category['label'], isFixed = false) => ({ id, name, icon: id, label, isFixed });

export const DEFAULT_CATEGORIES: Category[] = [
  row('food', 'Food', 'need'),
  row('tea', 'Tea and snacks', 'want'),
  row('travel', 'Travel', 'need'),
  row('groceries', 'Groceries', 'need'),
  row('fuel', 'Fuel', 'need'),
  row('shopping', 'Shopping', 'want'),
  row('fun', 'Fun', 'want'),
  row('rent', 'Rent', 'need', true),
  row('bills', 'Bills', 'need', true),
  row('recharge', 'Recharge', 'need', true),
  row('subscriptions', 'Subscriptions', 'want', true),
  row('health', 'Health', 'need'),
  row('education', 'Education', 'need'),
  row(UNLOGGED, 'Unlogged', 'want'),
].map((category, position) => ({ ...category, position }));

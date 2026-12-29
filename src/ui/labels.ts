import { addDays, weekdayIndex, type Day } from '../rules/dates';
import type { Label } from '../rules/types';

const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
export const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export const weekdayName = (day: Day) => DAYS[weekdayIndex(day)];

/** Today, Yesterday, or "Tue 19 Jan". The year is added when it isn't this year. */
export function dayLabel(day: Day, today: Day): string {
  if (day === today) return 'Today';
  if (day === addDays(today, -1)) return 'Yesterday';
  const [year, month, date] = day.split('-');
  const text = `${weekdayName(day).slice(0, 3)} ${Number(date)} ${MONTHS[Number(month) - 1]}`;
  return year === today.slice(0, 4) ? text : `${text} ${year}`;
}

/** 3 Jan */
export const shortDay = (day: Day) => `${Number(day.slice(8))} ${MONTHS[Number(day.slice(5, 7)) - 1]}`;

export const LABELS: Record<Label, string> = { need: 'Need', want: 'Want', savings: 'Savings' };
export const NEXT_LABEL: Record<Label, Label> = { need: 'want', want: 'savings', savings: 'need' };

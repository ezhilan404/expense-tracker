// A day is a "YYYY-MM-DD" string in the phone's own time zone. Weeks run Monday to Sunday.

export type Day = string;
export type Range = { from: Day; to: Day };

const toUtc = (day: Day) => {
  const [y, m, d] = day.split('-').map(Number);
  return Date.UTC(y, m - 1, d);
};

/** The calendar day on the phone, not the UTC day: 1 AM in India is still "today". */
export function dayOf(date: Date): Day {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export function addDays(day: Day, count: number): Day {
  return new Date(toUtc(day) + count * 86_400_000).toISOString().slice(0, 10);
}

export function daysBetween(from: Day, to: Day): number {
  return Math.round((toUtc(to) - toUtc(from)) / 86_400_000);
}

/** Monday is 0, Sunday is 6. */
export function weekdayIndex(day: Day): number {
  return (new Date(toUtc(day)).getUTCDay() + 6) % 7;
}

export function weekOf(day: Day): Range {
  const from = addDays(day, -weekdayIndex(day));
  return { from, to: addDays(from, 6) };
}

export function monthOf(day: Day): Range {
  const [y, m] = day.split('-').map(Number);
  return { from: `${day.slice(0, 7)}-01`, to: new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10) };
}

/** Days left in a range, counting today. */
export function daysLeft(range: Range, today: Day): number {
  return Math.max(0, daysBetween(today, range.to) + 1);
}

export type Comparison = { now: Range; before: Range };

/** Thursday is compared with last Thursday, so half a week is never compared with a full one. */
export function sameWeekSoFar(today: Day): Comparison {
  const { from } = weekOf(today);
  return { now: { from, to: today }, before: { from: addDays(from, -7), to: addDays(today, -7) } };
}

/** The 21st is compared with last month up to the 21st, or its last day if it's shorter. */
export function sameMonthSoFar(today: Day): Comparison {
  const { from } = monthOf(today);
  const last = monthOf(addDays(from, -1));
  const sameDate = `${last.from.slice(0, 7)}-${today.slice(8)}`;
  return { now: { from, to: today }, before: { from: last.from, to: sameDate < last.to ? sameDate : last.to } };
}

export const inRange = (day: Day, range: Range) => day >= range.from && day <= range.to;

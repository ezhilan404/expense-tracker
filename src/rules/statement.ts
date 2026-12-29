import type { Day } from './dates';
import type { Paise } from './money';

/** One word on the page. Positions are in points from the top left. */
export type Word = { page: number; x: number; right: number; y: number; text: string };

export type StatementRow = {
  /** The same payment always gets the same ref, so importing overlapping statements never adds it twice. */
  ref: string;
  day: Day;
  amount: Paise;
  direction: 'out' | 'in';
  /** The bank's own balance after this payment. */
  balance: Paise;
  text: string;
};

export class StatementError extends Error {}

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

/** 01.12.2026, 01/12/26, 01-Dec-2026 or 1 Dec 2026. Indian statements put the day first. */
export function readDay(text: string): Day | null {
  const m = /^(\d{1,2})[./\- ](\d{1,2}|[A-Za-z]{3})[A-Za-z]*[./\- ](\d{4}|\d{2})$/.exec(text.trim());
  if (!m) return null;
  const month = /^\d/.test(m[2]) ? Number(m[2]) : MONTHS.indexOf(m[2].toLowerCase()) + 1;
  const [date, year] = [Number(m[1]), Number(m[3].length === 2 ? `20${m[3]}` : m[3])];
  const real = new Date(Date.UTC(year, month - 1, date));
  if (month < 1 || real.getUTCMonth() !== month - 1 || real.getUTCDate() !== date) return null;
  return real.toISOString().slice(0, 10);
}

/** Amounts always have two decimals in a statement, which keeps reference numbers out. */
function readMoney(text: string): Paise | null {
  const m = /^(-?)₹?([\d,]+)\.(\d\d)(?:\(?(cr|dr)\.?\)?)?$/i.exec(text);
  if (!m) return null;
  const value = Number(m[2].replace(/,/g, '')) * 100 + Number(m[3]);
  return m[1] || m[4]?.toLowerCase() === 'dr' ? -value : value;
}

type Anchor = { page: number; y: number; day: Day; dateRight: number; amounts: { value: Paise; x: number; right: number }[] };

/** The dated lines: a date on the left, then an amount and a balance on the right. */
function findAnchors(words: Word[]): Anchor[] {
  const anchors: Anchor[] = [];
  const lines = new Map<string, Word[]>();
  for (const w of words) {
    // Rounding alone could split one line in two, so nearby heights share a line.
    const key = [0, -1, 1, -2, 2].map((d) => `${w.page}:${Math.round(w.y) + d}`).find((k) => lines.has(k)) ?? `${w.page}:${Math.round(w.y)}`;
    lines.set(key, [...(lines.get(key) ?? []), w]);
  }
  for (const line of lines.values()) {
    line.sort((a, b) => a.x - b.x);
    // A serial number may come before the date, and "1 Dec 2026" is three words.
    let found: { day: Day; right: number } | null = null;
    for (let i = 0; i < Math.min(3, line.length) && !found; i++) {
      for (const size of [1, 3]) {
        const day = readDay(line.slice(i, i + size).map((w) => w.text).join(' '));
        if (day) found = { day, right: line[Math.min(i + size, line.length) - 1].right };
        if (found) break;
      }
    }
    if (!found) continue;
    const amounts = line
      .filter((w) => w.x > found.right)
      .map((w) => ({ value: readMoney(w.text), x: w.x, right: w.right }))
      // Some banks print 0.00 in the empty column.
      .filter((a, i, all): a is Anchor['amounts'][number] => a.value !== null && (a.value !== 0 || i === all.length - 1));
    if (amounts.length >= 2) anchors.push({ page: line[0].page, y: line[0].y, day: found.day, dateRight: found.right, amounts: amounts.slice(-2) });
  }
  return anchors.sort((a, b) => a.page - b.page || a.y - b.y);
}

/** The words around each dated line that describe the payment. */
function describe(words: Word[], anchors: Anchor[]): string[] {
  const amountLeft = Math.min(...anchors.map((a) => a.amounts[0].x));
  const dateRight = Math.max(...anchors.map((a) => a.dateRight));
  const middle = words.filter((w) => w.x > dateRight && w.right < amountLeft && !readDay(w.text)).sort((a, b) => a.page - b.page || a.y - b.y || a.x - b.x);
  return anchors.map((anchor, i) => {
    const next = anchors[i + 1];
    // The payee can sit slightly above the date, so each row starts a little higher than its date.
    const own = middle.filter((w) => w.page === anchor.page && w.y >= anchor.y - 8 && (next?.page !== anchor.page || w.y < next.y - 8));
    const kept: Word[] = [];
    for (const w of own) {
      // A big gap means the footer has started.
      if (kept.length && w.y - kept[kept.length - 1].y > 15) break;
      kept.push(w);
    }
    // Words on one line can differ in height by a hair.
    kept.sort((a, b) => (Math.abs(a.y - b.y) < 2 ? a.x - b.x : a.y - b.y));
    return kept.map((w) => w.text).join(' ');
  });
}

/**
 * Reads any statement laid out as a table with a date, an amount and a running balance.
 * Whether money went in or out comes from the balance itself, and every row must agree with the
 * one before it. If one doesn't, nothing is imported.
 */
export function readStatement(words: Word[]): StatementRow[] {
  const anchors = findAnchors(words);
  if (!anchors.length) throw new StatementError('No payments were found in that file. Choose the PDF statement from your bank, not a photo or scan of it.');
  const texts = describe(words, anchors);

  let rows = anchors.map((a, i) => ({ day: a.day, amount: Math.abs(a.amounts[0].value), right: a.amounts[0].right, balance: a.amounts[1].value, text: texts[i] }));
  const follows = (list: typeof rows) => list.filter((r, i) => i > 0 && Math.abs(r.balance - list[i - 1].balance) === r.amount).length;
  const reversed = [...rows].reverse();
  // Some banks list the newest payment first.
  if (rows.length > 1 && (rows[0].day > rows[rows.length - 1].day || (rows[0].day === rows[rows.length - 1].day && follows(reversed) > follows(rows)))) rows = reversed;
  if (follows(rows) !== rows.length - 1) throw new StatementError('Some rows in that statement couldn’t be read safely, so nothing was imported.');

  const directions = rows.map((r, i) => (i === 0 ? null : r.balance < rows[i - 1].balance ? 'out' : 'in') as 'out' | 'in' | null);
  directions[0] = firstDirection(rows, directions, words);

  const seen = new Map<string, number>();
  return rows.map(({ day, amount, balance, text }, i) => {
    const key = `${day}|${directions[i]}|${amount}|${balance}`;
    const times = seen.get(key) ?? 0;
    seen.set(key, times + 1);
    return { ref: times ? `${key}|${times}` : key, day, amount, direction: directions[i]!, balance, text };
  });
}

/** The first row has no balance before it, so its column decides. */
function firstDirection(rows: { right: number }[], directions: ('out' | 'in' | null)[], words: Word[]): 'out' | 'in' {
  const distance = (d: 'out' | 'in') => {
    const known = rows.filter((_, i) => directions[i] === d).map((r) => Math.abs(r.right - rows[0].right));
    if (known.length) return Math.min(...known);
    const heading = d === 'out' ? /^(withdrawals?|debits?|dr\.?|paid)/i : /^(deposits?|credits?|cr\.?)/i;
    const heads = words.filter((w) => heading.test(w.text)).map((w) => Math.abs(w.right - rows[0].right));
    return heads.length ? Math.min(...heads) : Infinity;
  };
  return distance('in') < distance('out') ? 'in' : 'out';
}

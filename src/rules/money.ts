// Amounts are whole paise everywhere, so ₹0.10 + ₹0.20 never becomes ₹0.30000000004.

export type Paise = number;

/** Turns what was typed ("80", "12.5") into paise. Returns null if it isn't a valid amount. */
export function parseRupees(text: string): Paise | null {
  const clean = text.replace(/[₹,\s]/g, '');
  if (!/^\d{1,9}(\.\d{0,2})?$/.test(clean)) return null;
  const [rupees, paise = ''] = clean.split('.');
  return Number(rupees) * 100 + Number(paise.padEnd(2, '0'));
}

/** Groups digits the Indian way: 1234567 becomes 12,34,567. */
function group(whole: number): string {
  const digits = String(whole);
  if (digits.length <= 3) return digits;
  const head = digits.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/g, ',');
  return `${head},${digits.slice(-3)}`;
}

/** ₹1,500 for whole rupees, ₹12.50 when there are paise. */
export function formatRupees(amount: Paise): string {
  const abs = Math.abs(Math.round(amount));
  const paise = abs % 100;
  const text = `₹${group(Math.floor(abs / 100))}${paise ? `.${String(paise).padStart(2, '0')}` : ''}`;
  return amount < 0 ? `-${text}` : text;
}

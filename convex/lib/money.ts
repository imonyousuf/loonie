/* Money is whole cents everywhere, so sums never pick up floating-point dust. */

/** Reads "$1,234.56", "1234.5", "(12.00)", "12.00-", "12.00 CR", "-$3" into cents. Null if it isn't money. */
export function parseMoney(input: string): number | null {
  let s = input.trim();
  if (!s) return null;
  let sign = 1;
  if (/^\(.*\)$/.test(s)) { sign = -1; s = s.slice(1, -1); }
  if (/(CR|-)$/i.test(s)) { sign = -sign; s = s.replace(/\s*(CR|-)$/i, ""); }
  if (/DR$/i.test(s)) s = s.replace(/\s*DR$/i, "");
  if (s.startsWith("-")) { sign = -sign; s = s.slice(1); }
  else if (s.startsWith("+")) s = s.slice(1);
  s = s.replace(/^(CA|US|C)?\$/i, "").replace(/\s/g, "");
  if (s.startsWith("-")) { sign = -sign; s = s.slice(1); }
  // "1.234,56" (comma decimals) becomes "1234.56"
  if (/^\d{1,3}(\.\d{3})*,\d{2}$/.test(s) || /^\d+,\d{2}$/.test(s)) s = s.replace(/\./g, "").replace(",", ".");
  else s = s.replace(/,/g, "");
  if (!/^(\d+(\.\d{0,2})?|\.\d{1,2})$/.test(s)) return null;
  const cents = Math.round(Number(s) * 100);
  return sign * cents || 0;
}

/** "$1,234.56"; whole dollars drop the cents when `trim` is on. */
export function formatMoney(cents: number, opts: { trim?: boolean; sign?: boolean } = {}): string {
  const abs = Math.abs(Math.round(cents));
  const dollars = Math.floor(abs / 100).toLocaleString("en-CA");
  const rest = abs % 100;
  const body = opts.trim && rest === 0 ? dollars : `${dollars}.${String(rest).padStart(2, "0")}`;
  const sign = cents < 0 ? "−" : opts.sign && cents > 0 ? "+" : "";
  return `${sign}$${body}`;
}

export const sum = (xs: number[]): number => xs.reduce((a, b) => a + b, 0);

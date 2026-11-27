/* Reading the dates banks print: "2026-01-05", "01/05/2026", "5 Jan 2026", "Jan 5", "JAN05", "20260105". */

import { daysInMonth, toISO, type ISODate } from "./dates";

const MONTH: Record<string, number> = {
  jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, sept: 9, oct: 10, nov: 11, dec: 12,
  january: 1, february: 2, march: 3, april: 4, june: 6, july: 7, august: 8, september: 9, october: 10, november: 11, december: 12,
  // French statements
  janv: 1, fevr: 2, févr: 2, fev: 2, fév: 2, mars: 3, avr: 4, mai: 5, juin: 6, juil: 7, aout: 8, août: 8, déc: 12,
};

export const monthNumber = (word: string): number | null => MONTH[word.toLowerCase().replace(/\.$/, "")] ?? null;

const fullYear = (y: number) => (y < 100 ? 2000 + y : y);
const valid = (y: number, m: number, d: number) => y >= 1990 && y <= 2100 && m >= 1 && m <= 12 && d >= 1 && d <= daysInMonth(y, m);

export type DayOrder = "mdy" | "dmy";

/** What a date cell could mean. Numeric dates with slashes stay undecided between month-first and day-first. */
export interface LooseDate { y?: number; m?: number; d?: number; a?: number; b?: number }

/** Reads one date. Returns pieces: `a`/`b` are the two leading numbers of an ambiguous slash date. */
export function readDate(raw: string): LooseDate | null {
  const s = raw.trim().replace(/\s+/g, " ");
  if (!s) return null;
  let m: RegExpMatchArray | null;
  if ((m = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?:[ T].*)?$/))) return { y: +m[1], m: +m[2], d: +m[3] };
  if ((m = s.match(/^(\d{4})(\d{2})(\d{2})$/))) return { y: +m[1], m: +m[2], d: +m[3] };
  if ((m = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4}|\d{2})$/))) return { a: +m[1], b: +m[2], y: fullYear(+m[3]) };
  if ((m = s.match(/^(\d{1,2})[-/](\d{1,2})$/))) return { a: +m[1], b: +m[2] };
  // "Jan 5, 2026", "Jan 5", "JAN05", "January 5 2026"
  if ((m = s.match(/^([A-Za-zéûÉ]{3,9})\.? ?(\d{1,2})(?:,? (\d{4}|\d{2}))?$/))) {
    const mo = monthNumber(m[1]);
    if (mo) return { m: mo, d: +m[2], y: m[3] ? fullYear(+m[3]) : undefined };
  }
  // "5 Jan 2026", "05-Jan-26", "5 Jan"
  if ((m = s.match(/^(\d{1,2})[ -]([A-Za-zéûÉ]{3,9})\.?(?:[ -],?(\d{4}|\d{2}))?$/))) {
    const mo = monthNumber(m[2]);
    if (mo) return { m: mo, d: +m[1], y: m[3] ? fullYear(+m[3]) : undefined };
  }
  return null;
}

/** Decides month-first or day-first for a whole column: any value above 12 settles it. North American default otherwise. */
export function guessOrder(dates: LooseDate[]): DayOrder {
  let mdy = 0, dmy = 0;
  for (const d of dates) {
    if (d.a === undefined || d.b === undefined) continue;
    if (d.a > 12 && d.b <= 12) dmy++;
    if (d.b > 12 && d.a <= 12) mdy++;
  }
  return dmy > mdy ? "dmy" : "mdy";
}

/** Turns the pieces into a real date, or null if they don't make one. */
export function resolveDate(loose: LooseDate, order: DayOrder, fallbackYear: number): ISODate | null {
  const y = loose.y ?? fallbackYear;
  const m = loose.m ?? (order === "mdy" ? loose.a : loose.b);
  const d = loose.d ?? (order === "mdy" ? loose.b : loose.a);
  if (m === undefined || d === undefined || !valid(y, m, d)) return null;
  return toISO(y, m, d);
}

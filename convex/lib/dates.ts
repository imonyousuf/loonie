/* Calendar dates as "YYYY-MM-DD" strings. Bills and paydays are days, not instants, so nothing here
   touches time zones: the browser says what today is, and everything else is day arithmetic. */

export type ISODate = string;

export const CADENCES = ["once", "weekly", "biweekly", "monthly", "quarterly", "yearly"] as const;
export type Cadence = (typeof CADENCES)[number];

export const PAY_FREQUENCIES = ["weekly", "biweekly", "semimonthly", "monthly"] as const;
export type PayFrequency = (typeof PAY_FREQUENCIES)[number];

const pad = (n: number) => String(n).padStart(2, "0");

export function isISODate(s: unknown): s is ISODate {
  if (typeof s !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const { y, m, d } = parts(s);
  return m >= 1 && m <= 12 && d >= 1 && d <= daysInMonth(y, m);
}

export function parts(date: ISODate): { y: number; m: number; d: number } {
  return { y: Number(date.slice(0, 4)), m: Number(date.slice(5, 7)), d: Number(date.slice(8, 10)) };
}

export const toISO = (y: number, m: number, d: number): ISODate => `${String(y).padStart(4, "0")}-${pad(m)}-${pad(d)}`;

export function daysInMonth(y: number, m: number): number {
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

/** Days since 1970-01-01, for subtracting dates. */
export function dayNumber(date: ISODate): number {
  const { y, m, d } = parts(date);
  return Math.round(Date.UTC(y, m - 1, d) / 86400000);
}

export function fromDayNumber(n: number): ISODate {
  const t = new Date(n * 86400000);
  return toISO(t.getUTCFullYear(), t.getUTCMonth() + 1, t.getUTCDate());
}

export const addDays = (date: ISODate, n: number): ISODate => fromDayNumber(dayNumber(date) + n);
export const diffDays = (a: ISODate, b: ISODate): number => dayNumber(a) - dayNumber(b);

/** Moves by whole months. `anchorDay` is the day of the month to aim for, so a bill due on the 31st
    lands on Feb 28 and then returns to Mar 31 instead of drifting to the 28th for good. */
export function addMonths(date: ISODate, n: number, anchorDay?: number): ISODate {
  const { y, m, d } = parts(date);
  const index = y * 12 + (m - 1) + n;
  const ny = Math.floor(index / 12), nm = (index % 12 + 12) % 12 + 1;
  return toISO(ny, nm, Math.min(anchorDay ?? d, daysInMonth(ny, nm)));
}

/** The next time something on this cadence comes due after `date`. A one-off has no next time. */
export function advance(date: ISODate, cadence: Cadence, anchorDay?: number): ISODate | null {
  switch (cadence) {
    case "once": return null;
    case "weekly": return addDays(date, 7);
    case "biweekly": return addDays(date, 14);
    case "monthly": return addMonths(date, 1, anchorDay);
    case "quarterly": return addMonths(date, 3, anchorDay);
    case "yearly": return addMonths(date, 12, anchorDay);
  }
}

/** The payday after this one. Twice a month means two fixed days 15 apart (the 1st and 16th, the 15th and
    30th...), with the later one pulled back to the month's last day when the month is short. */
export function nextPayday(payday: ISODate, frequency: PayFrequency, anchorDay?: number): ISODate {
  if (frequency === "weekly") return addDays(payday, 7);
  if (frequency === "biweekly") return addDays(payday, 14);
  if (frequency === "monthly") return addMonths(payday, 1, anchorDay);
  const { y, m, d } = parts(payday);
  const first = ((anchorDay ?? d) - 1) % 15 + 1; // the earlier of the two days, 1 to 15
  if (d < first) return toISO(y, m, first);
  const second = Math.min(first + 15, daysInMonth(y, m));
  if (d < second) return toISO(y, m, second);
  return addMonths(toISO(y, m, 1), 1, first);
}

/** Rolls a payday forward until it is today or later. */
export function upcomingPayday(payday: ISODate, frequency: PayFrequency, today: ISODate, anchorDay?: number): ISODate {
  let p = payday;
  for (let i = 0; i < 600 && p < today; i++) p = nextPayday(p, frequency, anchorDay);
  return p;
}

/** How many paydays there are in a typical year. */
export const PAYDAYS_PER_YEAR: Record<PayFrequency, number> = { weekly: 52, biweekly: 26, semimonthly: 24, monthly: 12 };

/** About how many times a cadence comes due in a month, for monthly totals. */
export const PER_MONTH: Record<Cadence, number> = { once: 0, weekly: 52 / 12, biweekly: 26 / 12, monthly: 1, quarterly: 1 / 3, yearly: 1 / 12 };

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

/** "Fri, Nov 14", with the year added when it isn't this year. */
export function formatDate(date: ISODate, today?: ISODate, weekday = true): string {
  const { y, m, d } = parts(date);
  const wd = DAYS[new Date(Date.UTC(y, m - 1, d)).getUTCDay()];
  const year = today && parts(today).y !== y ? `, ${y}` : "";
  return `${weekday ? `${wd}, ` : ""}${MONTHS[m - 1]} ${d}${year}`;
}

/** "today", "tomorrow", "in 4 days", "3 days ago". */
export function relativeDay(date: ISODate, today: ISODate): string {
  const n = diffDays(date, today);
  if (n === 0) return "today";
  if (n === 1) return "tomorrow";
  if (n === -1) return "yesterday";
  return n > 0 ? `in ${n} days` : `${-n} days ago`;
}

/** Today in the browser's own time zone. */
export function localToday(now: Date = new Date()): ISODate {
  return toISO(now.getFullYear(), now.getMonth() + 1, now.getDate());
}

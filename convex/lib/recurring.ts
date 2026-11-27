/* Spotting subscriptions and bills in a list of transactions: the same merchant charging about the same
   amount at a steady interval. */

import { addDays, addMonths, diffDays, parts, type Cadence, type ISODate } from "./dates";
import { merchantKey, titleCase } from "./categories";

export interface RecurringGuess {
  key: string;
  name: string;
  amountCents: number;
  cadence: Exclude<Cadence, "once">;
  lastDate: ISODate;
  nextDue: ISODate;
  count: number;
}

const median = (xs: number[]) => { const s = [...xs].sort((a, b) => a - b); const m = s.length >> 1; return s.length % 2 ? s[m] : Math.round((s[m - 1] + s[m]) / 2); };

const WINDOWS: [RecurringGuess["cadence"], number, number][] = [
  ["weekly", 6, 8], ["biweekly", 13, 15], ["monthly", 26, 34], ["quarterly", 85, 97], ["yearly", 355, 375],
];

/** Charges that repeat. Needs three in a row for weekly or biweekly, two for monthly and longer. */
export function detectRecurring(transactions: { date: ISODate; description: string; amountCents: number }[]): RecurringGuess[] {
  const groups = new Map<string, { date: ISODate; cents: number }[]>();
  for (const t of transactions) {
    if (t.amountCents >= 0) continue;
    const key = merchantKey(t.description);
    if (!key) continue;
    (groups.get(key) ?? groups.set(key, []).get(key)!).push({ date: t.date, cents: -t.amountCents });
  }
  const out: RecurringGuess[] = [];
  for (const [key, all] of groups) {
    // a merchant can bill two things (phone and internet); treat each price point on its own
    const byAmount: { date: ISODate; cents: number }[][] = [];
    for (const c of all.sort((a, b) => (a.date < b.date ? -1 : 1))) {
      const bucket = byAmount.find((b) => Math.abs(b[0].cents - c.cents) <= Math.max(200, b[0].cents * 0.12));
      if (bucket) bucket.push(c); else byAmount.push([c]);
    }
    for (const charges of byAmount) {
      if (charges.length < 2) continue;
      const gaps = charges.slice(1).map((c, i) => diffDays(c.date, charges[i].date));
      const gap = median(gaps);
      const window = WINDOWS.find(([, lo, hi]) => gap >= lo && gap <= hi);
      if (!window) continue;
      const [cadence, lo, hi] = window;
      const steady = gaps.filter((g) => g >= lo - 2 && g <= hi + 2).length / gaps.length;
      const needed = cadence === "weekly" || cadence === "biweekly" ? 3 : 2;
      if (charges.length < needed || steady < 0.7) continue;
      const lastDate = charges[charges.length - 1].date;
      const nextDue = cadence === "weekly" ? addDays(lastDate, 7) : cadence === "biweekly" ? addDays(lastDate, 14)
        : addMonths(lastDate, cadence === "monthly" ? 1 : cadence === "quarterly" ? 3 : 12, parts(lastDate).d);
      out.push({ key: `${key}|${cadence}|${Math.round(median(charges.map((c) => c.cents)) / 100)}`, name: titleCase(key), amountCents: median(charges.map((c) => c.cents)), cadence, lastDate, nextDue, count: charges.length });
    }
  }
  return out.sort((a, b) => b.amountCents - a.amountCents);
}

/* A stable id for each transaction in a statement, so importing the same statement twice (or two statements
   that overlap) doesn't double anything. Two identical coffees on one day stay two: the second gets "#2". */

import type { ISODate } from "./dates";

export function fingerprints(transactions: { date: ISODate; description: string; amountCents: number }[]): string[] {
  const seen = new Map<string, number>();
  return transactions.map((t) => {
    const base = `${t.date}|${t.amountCents}|${t.description.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim()}`;
    const n = (seen.get(base) ?? 0) + 1;
    seen.set(base, n);
    return n === 1 ? base : `${base}#${n}`;
  });
}

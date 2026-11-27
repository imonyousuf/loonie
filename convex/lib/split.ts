/* The paycheque split: given one paycheque and everything that needs money before the next one, decide
   how much goes in each envelope. Pure arithmetic in cents, shared by the server and the browser. */

import { advance, type Cadence, type ISODate } from "./dates";

export interface SplitBill { id: string; name: string; amountCents: number; nextDue: ISODate; cadence: Cadence; anchorDay?: number; autopay?: boolean }
export interface SplitDebt { id: string; person: string; remainingCents: number; perPayCents: number }
export interface SplitInput {
  payCents: number;
  /** today's date. Bills due between today and payday were the last paycheque's job, so they're left out. */
  today?: ISODate;
  payday: ISODate;
  /** bills due before this date are this paycheque's job */
  nextPayday: ISODate;
  bills: SplitBill[];
  debts: SplitDebt[];
  /** groceries, gas, transit: what you need to get to the next payday */
  essentialsCents: number;
  emergency: { balanceCents: number; targetCents: number; perPayCents: number };
}

export interface DueItem { billId: string; name: string; dueDate: ISODate; amountCents: number; overdue: boolean; autopay: boolean }
export interface OwedItem { debtId: string; person: string; amountCents: number; plannedCents: number }
export interface Split {
  payCents: number;
  due: DueItem[];
  /** unpaid bills due between today and payday: not this paycheque's, but worth showing */
  before: DueItem[];
  billsCents: number;
  essentialsCents: number;
  owed: OwedItem[];
  owedCents: number;
  emergencyCents: number;
  /** what is left after everything above, on top of essentials */
  freeCents: number;
  /** bills this paycheque can't cover, if any */
  shortCents: number;
  /** what was cut to make it fit, most painful first */
  trimmed: ("essentials" | "owed" | "emergency")[];
}

/** Every time a bill comes due from its next due date up to (not including) `before`. */
export function occurrences(bill: Pick<SplitBill, "nextDue" | "cadence" | "anchorDay">, before: ISODate, limit = 60): ISODate[] {
  const out: ISODate[] = [];
  let d: ISODate | null = bill.nextDue;
  while (d && d < before && out.length < limit) {
    out.push(d);
    d = advance(d, bill.cadence, bill.anchorDay);
  }
  return out;
}

/**
 * Fills the envelopes in the order that keeps you out of trouble: bills that come due before the next
 * payday, then essentials, then people you owe, then the emergency fund. Whatever is left is free to
 * spend. When the paycheque can't cover it all, the later envelopes are trimmed first.
 */
export function planSplit(input: SplitInput): Split {
  const due: DueItem[] = [], before: DueItem[] = [];
  // once payday has come, anything still unpaid from before it is overdue and this paycheque has to cover it
  const today = input.today !== undefined && input.today < input.payday ? input.today : input.payday;
  for (const b of input.bills) {
    for (const date of occurrences(b, input.nextPayday)) {
      const item = { billId: b.id, name: b.name, dueDate: date, amountCents: b.amountCents, overdue: date < today, autopay: !!b.autopay };
      if (date >= today && date < input.payday) before.push(item); else due.push(item);
    }
  }
  const byDate = (a: DueItem, b: DueItem) => (a.dueDate < b.dueDate ? -1 : a.dueDate > b.dueDate ? 1 : a.name.localeCompare(b.name));
  due.sort(byDate);
  before.sort(byDate);

  let left = Math.max(0, Math.round(input.payCents));
  const take = (want: number) => { const got = Math.max(0, Math.min(left, Math.round(want))); left -= got; return got; };
  const trimmed: Split["trimmed"] = [];

  const billsWanted = due.reduce((s, d) => s + d.amountCents, 0);
  const billsCents = take(billsWanted);

  const essentialsCents = take(input.essentialsCents);
  if (essentialsCents < Math.max(0, input.essentialsCents)) trimmed.push("essentials");

  const owed: OwedItem[] = [];
  let owedShort = false;
  for (const d of input.debts) {
    const planned = Math.max(0, Math.min(d.perPayCents, d.remainingCents));
    if (planned <= 0) continue;
    const got = take(planned);
    if (got < planned) owedShort = true;
    owed.push({ debtId: d.id, person: d.person, amountCents: got, plannedCents: planned });
  }
  if (owedShort) trimmed.push("owed");

  const room = Math.max(0, input.emergency.targetCents - input.emergency.balanceCents);
  const emergencyWanted = Math.max(0, Math.min(input.emergency.perPayCents, room));
  const emergencyCents = take(emergencyWanted);
  if (emergencyCents < emergencyWanted) trimmed.push("emergency");

  return {
    payCents: Math.max(0, Math.round(input.payCents)),
    due, before, billsCents, essentialsCents, owed,
    owedCents: owed.reduce((s, o) => s + o.amountCents, 0),
    emergencyCents,
    freeCents: left,
    shortCents: billsWanted - billsCents,
    trimmed,
  };
}

/** Bills as they stand after this pay period: each one moved past `before`, ready to plan the next paycheque. */
export function rollBills<T extends SplitBill>(bills: T[], before: ISODate): T[] {
  const out: T[] = [];
  for (const b of bills) {
    let d: ISODate | null = b.nextDue;
    let guard = 0;
    while (d && d < before && guard++ < 60) d = advance(d, b.cadence, b.anchorDay);
    if (d) out.push({ ...b, nextDue: d });
  }
  return out;
}

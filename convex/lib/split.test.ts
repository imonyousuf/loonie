import { describe, expect, it } from "vitest";
import { occurrences, planSplit, rollBills, type SplitBill, type SplitInput } from "./split";

const bills: SplitBill[] = [
  { id: "rent", name: "Rent", amountCents: 145000, nextDue: "2026-12-01", cadence: "monthly", anchorDay: 1 },
  { id: "phone", name: "Phone", amountCents: 6500, nextDue: "2026-11-18", cadence: "monthly", anchorDay: 18 },
  { id: "gym", name: "Gym", amountCents: 1200, nextDue: "2026-11-14", cadence: "biweekly" },
  { id: "insurance", name: "Car insurance", amountCents: 21000, nextDue: "2026-11-27", cadence: "monthly", anchorDay: 27 },
];
const base: SplitInput = {
  payCents: 180000, payday: "2026-11-13", nextPayday: "2026-11-27", bills,
  debts: [{ id: "d1", person: "Rafi", remainingCents: 30000, perPayCents: 10000 }],
  essentialsCents: 40000,
  emergency: { balanceCents: 50000, targetCents: 300000, perPayCents: 15000 },
};
const total = (s: ReturnType<typeof planSplit>) => s.billsCents + s.essentialsCents + s.owedCents + s.emergencyCents + s.freeCents;

describe("which bills a paycheque covers", () => {
  it("takes bills due from payday up to, but not on, the next payday", () => {
    const s = planSplit(base);
    expect(s.due.map((d) => [d.name, d.dueDate])).toEqual([["Gym", "2026-11-14"], ["Phone", "2026-11-18"]]);
    expect(s.billsCents).toBe(7700);
  });

  it("counts a weekly bill once for every time it falls due", () => {
    const weekly: SplitBill = { id: "w", name: "Transit pass", amountCents: 2500, nextDue: "2026-11-13", cadence: "weekly" };
    expect(occurrences(weekly, "2026-11-27")).toEqual(["2026-11-13", "2026-11-20"]);
    expect(planSplit({ ...base, bills: [weekly] }).billsCents).toBe(5000);
  });

  it("includes unpaid bills from before payday and marks them overdue", () => {
    const late: SplitBill = { id: "h", name: "Hydro", amountCents: 9000, nextDue: "2026-11-05", cadence: "monthly", anchorDay: 5 };
    const s = planSplit({ ...base, bills: [late] });
    expect(s.due).toEqual([{ billId: "h", name: "Hydro", dueDate: "2026-11-05", amountCents: 9000, overdue: true, autopay: false }]);
  });

  it("leaves bills due between today and payday to the last paycheque, and takes on ones already overdue", () => {
    const hydro: SplitBill = { id: "h", name: "Hydro", amountCents: 9000, nextDue: "2026-11-12", cadence: "monthly", anchorDay: 12 };
    const old: SplitBill = { id: "o", name: "Parking ticket", amountCents: 4000, nextDue: "2026-11-03", cadence: "once" };
    const s = planSplit({ ...base, today: "2026-11-10", bills: [hydro, old] });
    expect(s.before.map((d) => d.name)).toEqual(["Hydro"]);
    expect(s.due).toMatchObject([{ name: "Parking ticket", overdue: true }]);
    expect(s.billsCents).toBe(4000);
    // on payday itself, an unpaid Hydro bill is overdue and this paycheque covers it
    expect(planSplit({ ...base, today: "2026-11-13", bills: [hydro, old] })).toMatchObject({ before: [], billsCents: 13000 });
  });

  it("leaves a one-off bill out once its date has passed the window", () => {
    const once: SplitBill = { id: "o", name: "Licence renewal", amountCents: 9000, nextDue: "2026-12-20", cadence: "once" };
    expect(planSplit({ ...base, bills: [once] }).due).toEqual([]);
  });
});

describe("filling the envelopes", () => {
  it("fills bills, essentials, people owed and the emergency fund, and leaves the rest free", () => {
    const s = planSplit(base);
    expect(s).toMatchObject({ billsCents: 7700, essentialsCents: 40000, owedCents: 10000, emergencyCents: 15000, freeCents: 107300, shortCents: 0, trimmed: [] });
  });

  it("always adds up to exactly the paycheque", () => {
    for (const pay of [0, 1, 7699, 7700, 50000, 61234, 180000, 999999]) {
      const s = planSplit({ ...base, payCents: pay });
      expect(total(s) + 0).toBe(pay);
      for (const v of [s.billsCents, s.essentialsCents, s.owedCents, s.emergencyCents, s.freeCents]) expect(v).toBeGreaterThanOrEqual(0);
    }
  });

  it("trims the emergency fund first, then people owed, then essentials, when money is tight", () => {
    expect(planSplit({ ...base, payCents: 60000 })).toMatchObject({ billsCents: 7700, essentialsCents: 40000, owedCents: 10000, emergencyCents: 2300, freeCents: 0, trimmed: ["emergency"] });
    expect(planSplit({ ...base, payCents: 50000 })).toMatchObject({ essentialsCents: 40000, owedCents: 2300, emergencyCents: 0, trimmed: ["owed", "emergency"] });
    expect(planSplit({ ...base, payCents: 30000 })).toMatchObject({ billsCents: 7700, essentialsCents: 22300, owedCents: 0, trimmed: ["essentials", "owed", "emergency"] });
  });

  it("reports how far short the paycheque is when it can't cover the bills", () => {
    const s = planSplit({ ...base, payCents: 5000 });
    expect(s).toMatchObject({ billsCents: 5000, shortCents: 2700, freeCents: 0 });
  });

  it("never pays a person more than is still owed", () => {
    const s = planSplit({ ...base, debts: [{ id: "d", person: "Rafi", remainingCents: 4000, perPayCents: 10000 }, { id: "e", person: "Sam", remainingCents: 0, perPayCents: 5000 }] });
    expect(s.owed).toEqual([{ debtId: "d", person: "Rafi", amountCents: 4000, plannedCents: 4000 }]);
  });

  it("stops feeding the emergency fund once it reaches its target", () => {
    expect(planSplit({ ...base, emergency: { balanceCents: 295000, targetCents: 300000, perPayCents: 15000 } }).emergencyCents).toBe(5000);
    expect(planSplit({ ...base, emergency: { balanceCents: 300000, targetCents: 300000, perPayCents: 15000 } }).emergencyCents).toBe(0);
  });
});

describe("looking ahead to the paycheque after", () => {
  it("rolls each bill past the pay period, dropping one-offs that have come due", () => {
    const rolled = rollBills([...bills, { id: "o", name: "One-off", amountCents: 100, nextDue: "2026-11-20", cadence: "once" }], "2026-11-27");
    expect(rolled.map((b) => [b.id, b.nextDue])).toEqual([["rent", "2026-12-01"], ["phone", "2026-12-18"], ["gym", "2026-11-28"], ["insurance", "2026-11-27"]]);
  });

  it("shows the rent paycheque coming", () => {
    const next = planSplit({ ...base, payday: "2026-11-27", nextPayday: "2026-12-11", bills: rollBills(bills, "2026-11-27") });
    expect(next.due.map((d) => d.name)).toEqual(["Car insurance", "Gym", "Rent"]);
    expect(next.billsCents).toBe(167200);
  });
});

/// <reference types="vite/client" />
import { convexTest } from "convex-test";
import { describe, expect, it, vi } from "vitest";
import { api, internal } from "./_generated/api";
import { fingerprints } from "./lib/fingerprint";
import schema from "./schema";

const modules = import.meta.glob("./**/*.ts");

/** A fresh backend with one signed-in user. */
async function setup(opts: { guest?: boolean } = {}) {
  const t = convexTest(schema, modules);
  const userId = await t.run((ctx) => ctx.db.insert("users", opts.guest ? { isAnonymous: true } : { email: "imon@example.com" }));
  return { t, userId, me: t.withIdentity({ subject: `${userId}|session` }) };
}
async function another(t: ReturnType<typeof convexTest>) {
  const id = await t.run((ctx) => ctx.db.insert("users", { email: "other@example.com" }));
  return t.withIdentity({ subject: `${id}|session` });
}

const settings = { name: "Imon", payCents: 180000, payFrequency: "biweekly" as const, payday: "2026-11-13", essentialsCents: 40000, emergencyTargetCents: 300000, emergencyPerPayCents: 15000 };
const bill = (over: Partial<{ name: string; amountCents: number; cadence: "once" | "monthly" | "biweekly"; nextDue: string }> = {}) =>
  ({ name: "Phone", amountCents: 6500, cadence: "monthly" as const, nextDue: "2026-11-18", kind: "bill" as const, autopay: false, ...over });

describe("signing in and setting up", () => {
  it("shows nothing to someone signed out, and refuses their requests", async () => {
    const { t } = await setup();
    expect(await t.query(api.profile.me, {})).toBeNull();
    await expect(t.query(api.bills.list, {})).rejects.toThrow(/Sign in/);
    await expect(t.mutation(api.bills.add, bill())).rejects.toThrow(/Sign in/);
  });

  it("saves the setup once and reports it back", async () => {
    const { me } = await setup();
    expect((await me.query(api.profile.me, {}))?.profile).toBeNull();
    await me.mutation(api.profile.setUp, settings);
    const mine = await me.query(api.profile.me, {});
    expect(mine).toMatchObject({ email: "imon@example.com", guest: false, profile: { name: "Imon", payCents: 180000, payday: "2026-11-13", payAnchorDay: 13, demo: false } });
    await expect(me.mutation(api.profile.setUp, settings)).rejects.toThrow(/already set up/);
  });

  it("rejects settings that make no sense", async () => {
    const { me } = await setup();
    await expect(me.mutation(api.profile.setUp, { ...settings, payday: "2026-02-30" })).rejects.toThrow(/valid date/);
    await expect(me.mutation(api.profile.setUp, { ...settings, payCents: 0 })).rejects.toThrow(/more than zero/);
    await expect(me.mutation(api.profile.setUp, { ...settings, payCents: 1800.5 })).rejects.toThrow(/dollars and cents/);
    await expect(me.mutation(api.profile.setUp, { ...settings, name: "   " })).rejects.toThrow(/can't be empty/);
  });
});

describe("bills", () => {
  it("lists bills soonest first", async () => {
    const { me } = await setup();
    await me.mutation(api.bills.add, bill({ name: "Rent", nextDue: "2026-12-01" }));
    await me.mutation(api.bills.add, bill({ name: "Gym", nextDue: "2026-11-14" }));
    await me.mutation(api.bills.add, bill());
    expect((await me.query(api.bills.list, {})).map((b) => b.name)).toEqual(["Gym", "Phone", "Rent"]);
  });

  it("moves a bill to its next due date when it's paid, and back when that's undone", async () => {
    const { me } = await setup();
    const id = await me.mutation(api.bills.add, bill({ name: "Rent", nextDue: "2026-01-31" }));
    await me.mutation(api.bills.markPaid, { id, paidOn: "2026-01-30" });
    await me.mutation(api.bills.markPaid, { id, paidOn: "2026-02-27" });
    expect((await me.query(api.bills.list, {}))[0].nextDue).toBe("2026-03-31"); // via Feb 28, back to the 31st
    const payments = await me.query(api.bills.payments, {});
    expect(payments.map((p) => p.dueDate)).toEqual(["2026-02-28", "2026-01-31"]);
    await me.mutation(api.bills.undoPaid, { paymentId: payments[0]._id });
    expect((await me.query(api.bills.list, {}))[0].nextDue).toBe("2026-02-28");
  });

  it("finishes a one-off bill when it's paid, and brings it back if that's undone", async () => {
    const { me } = await setup();
    const id = await me.mutation(api.bills.add, bill({ name: "Licence", cadence: "once" }));
    await me.mutation(api.bills.markPaid, { id, paidOn: "2026-11-18" });
    expect(await me.query(api.bills.list, {})).toEqual([]);
    const [payment] = await me.query(api.bills.payments, {});
    await me.mutation(api.bills.undoPaid, { paymentId: payment._id });
    expect(await me.query(api.bills.list, {})).toMatchObject([{ name: "Licence", cadence: "once", nextDue: "2026-11-18" }]);
  });

  it("rejects a bill with no name, no amount or a bad date", async () => {
    const { me } = await setup();
    await expect(me.mutation(api.bills.add, bill({ name: "" }))).rejects.toThrow(/can't be empty/);
    await expect(me.mutation(api.bills.add, bill({ amountCents: 0 }))).rejects.toThrow(/more than zero/);
    await expect(me.mutation(api.bills.add, bill({ nextDue: "soon" }))).rejects.toThrow(/valid date/);
  });
});

describe("keeping each person's data to themselves", () => {
  it("never shows or changes another person's rows", async () => {
    const { t, me } = await setup();
    await me.mutation(api.profile.setUp, settings);
    const billId = await me.mutation(api.bills.add, bill());
    const debtId = await me.mutation(api.debts.add, { person: "Rafi", note: "", amountCents: 30000, perPayCents: 10000, createdOn: "2026-11-01" });
    const { importId } = await me.mutation(api.transactions.importBatch, { filename: "a.csv", kind: "csv", items: [{ date: "2026-11-04", description: "NETFLIX", amountCents: -2099, category: "Subscriptions", fingerprint: "f1" }] });
    const [tx] = (await me.query(api.transactions.month, { month: "2026-11" })).transactions;

    const other = await another(t);
    expect(await other.query(api.bills.list, {})).toEqual([]);
    expect(await other.query(api.debts.list, {})).toEqual([]);
    expect((await other.query(api.transactions.month, { month: "2026-11" })).transactions).toEqual([]);
    expect(await other.query(api.paycheques.plan, { today: "2026-11-10" })).toBeNull();
    await expect(other.mutation(api.bills.update, { id: billId, ...bill({ amountCents: 1 }) })).rejects.toThrow(/no longer exists/);
    await expect(other.mutation(api.bills.remove, { id: billId })).rejects.toThrow(/no longer exists/);
    await expect(other.mutation(api.bills.markPaid, { id: billId, paidOn: "2026-11-18" })).rejects.toThrow(/no longer exists/);
    await expect(other.mutation(api.debts.pay, { id: debtId, amountCents: 100, paidOn: "2026-11-18" })).rejects.toThrow(/no longer exists/);
    await expect(other.mutation(api.transactions.setCategory, { id: tx._id, category: "Fun" })).rejects.toThrow(/no longer exists/);
    await expect(other.mutation(api.transactions.removeImport, { id: importId })).rejects.toThrow(/no longer exists/);
    // and it's all still there for its owner
    expect(await me.query(api.bills.list, {})).toHaveLength(1);
    expect((await me.query(api.transactions.month, { month: "2026-11" })).transactions[0].category).toBe("Subscriptions");
  });
});

describe("payday", () => {
  async function ready() {
    const s = await setup();
    await s.me.mutation(api.profile.setUp, settings);
    await s.me.mutation(api.bills.add, bill());
    await s.me.mutation(api.bills.add, bill({ name: "Rent", amountCents: 145000, nextDue: "2026-12-01" }));
    const rafi = await s.me.mutation(api.debts.add, { person: "Rafi", note: "", amountCents: 30000, perPayCents: 10000, createdOn: "2026-11-01" });
    return { ...s, rafi };
  }

  it("plans this paycheque and warns about the next one", async () => {
    const { me } = await ready();
    const plan = (await me.query(api.paycheques.plan, { today: "2026-11-10" }))!;
    expect(plan).toMatchObject({ payday: "2026-11-13", nextPayday: "2026-11-27", owedTotalCents: 30000, peopleOwed: 1 });
    expect(plan.split).toMatchObject({ billsCents: 6500, essentialsCents: 40000, owedCents: 10000, emergencyCents: 15000, freeCents: 108500 });
    expect(plan.next.split).toMatchObject({ billsCents: 145000, essentialsCents: 35000, owedCents: 0, emergencyCents: 0, freeCents: 0, trimmed: ["essentials", "owed", "emergency"] });
  });

  it("tries a different paycheque amount without saving anything", async () => {
    const { me } = await ready();
    expect((await me.query(api.paycheques.plan, { today: "2026-11-10", payCents: 50000 }))!.split).toMatchObject({ payCents: 50000, owedCents: 3500, emergencyCents: 0 });
    expect((await me.query(api.paycheques.plan, { today: "2026-11-10" }))!.profile.payCents).toBe(180000);
  });

  it("records the split, pays people back, feeds the fund and moves to the next payday", async () => {
    const { me, rafi } = await ready();
    await me.mutation(api.paycheques.confirm, { today: "2026-11-13", amountCents: 180000, owed: [{ debtId: rafi, amountCents: 10000 }], emergencyCents: 15000 });
    expect(await me.query(api.paycheques.history, {})).toMatchObject([{ date: "2026-11-13", amountCents: 180000, billsCents: 6500, essentialsCents: 40000, owedCents: 10000, emergencyCents: 15000, freeCents: 108500 }]);
    expect((await me.query(api.debts.list, {}))[0]).toMatchObject({ remainingCents: 20000, payments: [{ amountCents: 10000, paidOn: "2026-11-13" }] });
    expect((await me.query(api.fund.get, {})).balanceCents).toBe(15000);
    expect((await me.query(api.paycheques.plan, { today: "2026-11-10" }))!.payday).toBe("2026-11-27");
  });

  it("changes nothing at all when the split doesn't add up", async () => {
    const { me, rafi } = await ready();
    await expect(me.mutation(api.paycheques.confirm, { today: "2026-11-13", amountCents: 60000, owed: [{ debtId: rafi, amountCents: 10000 }], emergencyCents: 15000 })).rejects.toThrow(/more than the paycheque/);
    await expect(me.mutation(api.paycheques.confirm, { today: "2026-11-13", amountCents: 180000, owed: [{ debtId: rafi, amountCents: 30001 }], emergencyCents: 0 })).rejects.toThrow(/more than you still owe Rafi/);
    expect(await me.query(api.paycheques.history, {})).toEqual([]);
    expect((await me.query(api.debts.list, {}))[0]).toMatchObject({ remainingCents: 30000, payments: [] });
    expect((await me.query(api.fund.get, {})).balanceCents).toBe(0);
    expect((await me.query(api.paycheques.plan, { today: "2026-11-10" }))!.payday).toBe("2026-11-13");
  });
});

describe("people owed and the emergency fund", () => {
  it("tracks what's left, refuses overpayment, and undoes a payment", async () => {
    const { me } = await setup();
    const id = await me.mutation(api.debts.add, { person: "Mom", note: "Rent help", amountCents: 50000, perPayCents: 5000, createdOn: "2026-11-01" });
    await me.mutation(api.debts.pay, { id, amountCents: 20000, paidOn: "2026-11-05" });
    await expect(me.mutation(api.debts.pay, { id, amountCents: 30001, paidOn: "2026-11-06" })).rejects.toThrow(/more than you still owe/);
    await expect(me.mutation(api.debts.update, { id, person: "Mom", note: "", amountCents: 10000, perPayCents: 0 })).rejects.toThrow(/already paid back more/);
    const [debt] = await me.query(api.debts.list, {});
    expect(debt.remainingCents).toBe(30000);
    await me.mutation(api.debts.undoPayment, { paymentId: debt.payments[0]._id });
    expect((await me.query(api.debts.list, {}))[0].remainingCents).toBe(50000);
  });

  it("won't let the emergency fund go below zero", async () => {
    const { me } = await setup();
    await me.mutation(api.fund.add, { amountCents: 20000, date: "2026-11-01", note: "Start" });
    await me.mutation(api.fund.add, { amountCents: -5000, date: "2026-11-03", note: "Flat tire" });
    await expect(me.mutation(api.fund.add, { amountCents: -15001, date: "2026-11-04", note: "" })).rejects.toThrow(/more than is in the fund/);
    expect((await me.query(api.fund.get, {})).balanceCents).toBe(15000);
  });
});

describe("statements", () => {
  const rows = [
    { date: "2026-11-04", description: "NETFLIX.COM 866", amountCents: -2099, category: "Subscriptions" },
    { date: "2026-11-05", description: "TIM HORTONS #2214", amountCents: -435, category: "Eating out" },
    { date: "2026-11-05", description: "TIM HORTONS #2214", amountCents: -435, category: "Eating out" },
    { date: "2026-11-06", description: "COSTCO GAS W1234", amountCents: -6000, category: "Groceries" },
    { date: "2026-11-13", description: "PAYROLL DEPOSIT", amountCents: 180000, category: "Income" },
    { date: "2026-11-14", description: "E-TRANSFER TO SAVINGS", amountCents: -20000, category: "Transfers" },
  ];
  const items = (list = rows) => { const f = fingerprints(list); return list.map((r, i) => ({ ...r, fingerprint: f[i] })); };

  it("saves a statement and totals the month, leaving transfers out of spending", async () => {
    const { me } = await setup();
    expect(await me.mutation(api.transactions.importBatch, { filename: "nov.csv", kind: "csv", items: items() })).toMatchObject({ added: 6, duplicates: 0 });
    const m = await me.query(api.transactions.month, { month: "2026-11" });
    expect(m.transactions.map((t) => t.date)[0]).toBe("2026-11-14");
    expect(m).toMatchObject({ inCents: 180000, outCents: 8969 });
    expect(m.categories).toEqual([{ category: "Groceries", cents: 6000 }, { category: "Subscriptions", cents: 2099 }, { category: "Eating out", cents: 870 }]);
    expect(await me.query(api.transactions.range, {})).toEqual({ first: "2026-11", last: "2026-11" });
  });

  it("skips what's already saved when a statement is imported twice or overlaps another", async () => {
    const { me } = await setup();
    await me.mutation(api.transactions.importBatch, { filename: "nov.csv", kind: "csv", items: items() });
    expect(await me.mutation(api.transactions.importBatch, { filename: "nov.csv", kind: "csv", items: items() })).toMatchObject({ added: 0, duplicates: 6 });
    const overlap = [...rows.slice(3), { date: "2026-11-20", description: "SPOTIFY", amountCents: -1242, category: "Subscriptions" }];
    expect(await me.mutation(api.transactions.importBatch, { filename: "late-nov.pdf", kind: "pdf", items: items(overlap) })).toMatchObject({ added: 1, duplicates: 3 });
    expect((await me.query(api.transactions.month, { month: "2026-11" })).transactions).toHaveLength(7);
  });

  it("adds later batches of a long statement to the same import", async () => {
    const { me } = await setup();
    const all = items();
    const first = await me.mutation(api.transactions.importBatch, { filename: "nov.csv", kind: "csv", items: all.slice(0, 3) });
    const second = await me.mutation(api.transactions.importBatch, { importId: first.importId, filename: "nov.csv", kind: "csv", items: all.slice(3) });
    expect(second).toMatchObject({ importId: first.importId, added: 6 });
    expect(await me.query(api.transactions.imports, {})).toMatchObject([{ filename: "nov.csv", added: 6, duplicates: 0 }]);
  });

  it("remembers a rule, applies it to the rest, and leaves your hand-picked categories alone", async () => {
    const { me } = await setup();
    const more = [...rows, { date: "2026-11-20", description: "COSTCO GAS W1234", amountCents: -5500, category: "Groceries" }, { date: "2026-11-21", description: "COSTCO GAS W9", amountCents: -100, category: "Groceries" }];
    await me.mutation(api.transactions.importBatch, { filename: "nov.csv", kind: "csv", items: items(more) });
    const find = async (cents: number) => (await me.query(api.transactions.month, { month: "2026-11" })).transactions.find((t) => t.amountCents === cents)!;
    await me.mutation(api.transactions.setCategory, { id: (await find(-100))._id, category: "Car" }); // picked by hand
    const result = await me.mutation(api.transactions.setCategory, { id: (await find(-6000))._id, category: "Gas & transit", rule: "Costco Gas" });
    expect(result.changed).toBe(1);
    expect((await find(-5500)).category).toBe("Gas & transit");
    expect((await find(-100)).category).toBe("Car");
    expect(await me.query(api.transactions.rules, {})).toMatchObject([{ match: "costco gas", category: "Gas & transit" }]);

    const [rule] = await me.query(api.transactions.rules, {});
    await me.mutation(api.transactions.removeRule, { id: rule._id });
    expect((await find(-5500)).category).toBe("Groceries"); // back to the starter rules
    expect((await find(-6000)).category).toBe("Gas & transit"); // set by hand along with the rule
  });

  it("removes a statement and everything that came from it", async () => {
    const { me } = await setup();
    const { importId } = await me.mutation(api.transactions.importBatch, { filename: "nov.csv", kind: "csv", items: items() });
    expect(await me.mutation(api.transactions.removeImport, { id: importId })).toBe(false);
    expect((await me.query(api.transactions.month, { month: "2026-11" })).transactions).toEqual([]);
    expect(await me.query(api.transactions.imports, {})).toEqual([]);
  });

  it("suggests bills from repeating charges until they're added or dismissed", async () => {
    const { me } = await setup();
    const repeat = (description: string, cents: number, d: string) => ["2026-08", "2026-09", "2026-10", "2026-11"].map((m) => ({ date: `${m}-${d}`, description, amountCents: cents, category: "Subscriptions" }));
    await me.mutation(api.transactions.importBatch, { filename: "all.csv", kind: "csv", items: items([...repeat("NETFLIX.COM 866-579-7172", -2099, "04"), ...repeat("SPOTIFY P3A1", -1242, "09")]) });
    const names = async () => (await me.query(api.transactions.suggestions, { today: "2026-11-10" })).map((s) => s.name);
    expect(await names()).toEqual(["Netflix.com", "Spotify"]);
    await me.mutation(api.bills.add, bill({ name: "Netflix", amountCents: 2099, nextDue: "2026-12-04" }));
    expect(await names()).toEqual(["Spotify"]);
    await me.mutation(api.transactions.dismissSuggestion, { name: "Spotify" });
    expect(await names()).toEqual([]);
  });
});

describe("the demo and deleting an account", () => {
  it("gives only guests sample data, and the plan works on it", async () => {
    const real = await setup();
    await expect(real.me.mutation(api.demo.start, { today: "2026-11-10" })).rejects.toThrow(/only for the demo/);

    const { me } = await setup({ guest: true });
    await me.mutation(api.demo.start, { today: "2026-11-10" });
    await me.mutation(api.demo.start, { today: "2026-11-10" }); // a second call adds nothing
    const plan = (await me.query(api.paycheques.plan, { today: "2026-11-10" }))!;
    expect(plan.payday).toBe("2026-11-13"); // the coming Friday
    expect(plan.profile.demo).toBe(true);
    expect(plan.split.billsCents + plan.split.essentialsCents + plan.split.owedCents + plan.split.emergencyCents + plan.split.freeCents).toBe(184522);
    expect(await me.query(api.bills.list, {})).toHaveLength(9);
    expect((await me.query(api.transactions.month, { month: "2026-10" })).transactions.length).toBeGreaterThan(30);
    expect((await me.query(api.profile.me, {}))?.guest).toBe(true);
  });

  it("deletes an account and every row it owned, and nobody else's", async () => {
    vi.useFakeTimers();
    const { t, me, userId } = await setup({ guest: true });
    await me.mutation(api.demo.start, { today: "2026-11-10" });
    const other = await another(t);
    await other.mutation(api.bills.add, bill());

    await me.mutation(api.account.remove, {});
    await t.finishAllScheduledFunctions(vi.runAllTimers);
    const left = await t.run(async (ctx) => {
      const counts: Record<string, number> = {};
      for (const table of ["profiles", "bills", "billPayments", "debts", "debtPayments", "fundEntries", "paycheques", "transactions", "imports", "rules", "dismissed"] as const) {
        counts[table] = (await ctx.db.query(table).collect()).filter((r) => r.userId === userId).length;
      }
      return { counts, user: await ctx.db.get(userId), others: (await ctx.db.query("bills").collect()).length };
    });
    expect(Object.values(left.counts).every((n) => n === 0)).toBe(true);
    expect(left.user).toBeNull();
    expect(left.others).toBe(1);
    vi.useRealTimers();
  });

  it("clears out demo accounts after a day, and keeps fresh ones and real ones", async () => {
    vi.useFakeTimers();
    const { t, me, userId } = await setup({ guest: true });
    await me.mutation(api.demo.start, { today: "2026-11-10" });
    const real = await another(t);
    await real.mutation(api.profile.setUp, settings);

    expect(await t.mutation(internal.demo.cleanUp, {})).toBe(0); // too fresh
    vi.advanceTimersByTime(25 * 60 * 60 * 1000);
    expect(await t.mutation(internal.demo.cleanUp, {})).toBe(1);
    await t.finishAllScheduledFunctions(vi.runAllTimers);
    expect(await t.run((ctx) => ctx.db.get(userId))).toBeNull();
    expect((await real.query(api.profile.me, {}))?.profile?.name).toBe("Imon");
    vi.useRealTimers();
  });
});

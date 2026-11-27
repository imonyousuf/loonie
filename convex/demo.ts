import { ConvexError, v } from "convex/values";
import { internal } from "./_generated/api";
import { internalMutation, mutation } from "./_generated/server";
import { categorize } from "./lib/categories";
import { addDays, addMonths, dayNumber, diffDays, parts, toISO, type ISODate } from "./lib/dates";
import { fingerprints } from "./lib/fingerprint";
import { day, profileOf, requireUser } from "./util";

/** A small repeatable random source, so the sample data looks the same for everyone. */
function rng(seed: number) {
  let s = seed >>> 0;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
}

/** The most recent given day of the month on or before `today`. */
const lastDayOfMonth = (today: ISODate, d: number): ISODate => {
  const { y, m } = parts(today);
  const thisMonth = toISO(y, m, d);
  return thisMonth <= today ? thisMonth : addMonths(thisMonth, -1, d);
};
const nextOn = (today: ISODate, d: number): ISODate => {
  const last = lastDayOfMonth(today, d);
  return last >= today ? last : addMonths(last, 1, d);
};

/**
 * Fills a guest account with a believable two months: a biweekly paycheque, rent, bills, subscriptions,
 * two people owed, an emergency fund, and bank transactions. Only guests get sample data.
 */
export const start = mutation({
  args: { today: v.string() },
  handler: async (ctx, args) => {
    const userId = await requireUser(ctx);
    const user = await ctx.db.get(userId);
    if (!user?.isAnonymous) throw new ConvexError("Sample data is only for the demo.");
    if (await profileOf(ctx, userId)) return;
    const today = day(args.today, "Today");

    // paid every second Friday; the next payday is the coming Friday (or today, if it's Friday)
    const weekday = new Date(dayNumber(today) * 86400000).getUTCDay();
    const payday = addDays(today, (5 - weekday + 7) % 7);
    await ctx.db.insert("profiles", {
      userId, name: "Sam", payCents: 184522, payFrequency: "biweekly", payday, payAnchorDay: parts(payday).d,
      essentialsCents: 42000, emergencyTargetCents: 300000, emergencyPerPayCents: 15000, demo: true, createdAt: Date.now(),
    });

    const bills: [string, number, "monthly" | "biweekly" | "yearly", ISODate, "bill" | "subscription", boolean][] = [
      ["Rent", 145000, "monthly", nextOn(today, 1), "bill", false],
      ["Hydro Ottawa", 8810, "monthly", nextOn(today, 12), "bill", false],
      ["Phone", 6500, "monthly", nextOn(today, 18), "bill", true],
      ["Internet", 7000, "monthly", nextOn(today, 22), "bill", true],
      ["Car insurance", 21040, "monthly", nextOn(today, 27), "bill", true],
      ["Netflix", 2099, "monthly", nextOn(today, 4), "subscription", true],
      ["Spotify", 1242, "monthly", nextOn(today, 9), "subscription", true],
      ["Gym", 2499, "biweekly", addDays(payday, 3), "subscription", true],
      ["Licence plate sticker", 12000, "yearly", addDays(today, 40), "bill", false],
    ];
    for (const [name, amountCents, cadence, nextDue, kind, autopay] of bills) {
      await ctx.db.insert("bills", { userId, name, amountCents, cadence, nextDue, anchorDay: parts(nextDue).d, kind, autopay });
    }

    const rafi = await ctx.db.insert("debts", { userId, person: "Rafi", note: "Car repair in September", amountCents: 60000, paidCents: 20000, perPayCents: 10000, createdOn: addDays(today, -62) });
    await ctx.db.insert("debts", { userId, person: "Mom", note: "First and last month's rent", amountCents: 150000, paidCents: 30000, perPayCents: 15000, createdOn: addDays(today, -120) });
    for (const back of [28, 14]) await ctx.db.insert("debtPayments", { userId, debtId: rafi, amountCents: 10000, paidOn: addDays(payday, -back) });

    await ctx.db.insert("fundEntries", { userId, amountCents: 55000, date: addDays(today, -90), note: "Starting balance" });
    for (const back of [42, 28, 14]) {
      const date = addDays(payday, -back);
      await ctx.db.insert("fundEntries", { userId, amountCents: 15000, date, note: "From your paycheque" });
      await ctx.db.insert("paycheques", { userId, date, amountCents: 184522, billsCents: back === 28 ? 163342 : 36849, essentialsCents: back === 28 ? 21180 : 42000, owedCents: back === 28 ? 0 : 25000, emergencyCents: back === 28 ? 0 : 15000, freeCents: back === 28 ? 0 : 65673 });
    }

    // two and a half months of bank transactions
    const rand = rng(20261110);
    const start = addDays(today, -75);
    const tx: { date: ISODate; description: string; amountCents: number }[] = [];
    const monthly: [number, string, number][] = [[1, "RENT - MINTO PROPERTIES", -145000], [4, "NETFLIX.COM 866-579-7172", -2099], [9, "SPOTIFY P3A1B2C3", -1242], [12, "HYDRO OTTAWA BILL PYMT", -8810], [18, "BELL MOBILITY", -6500], [22, "TEKSAVVY INTERNET", -7000], [27, "INTACT INSURANCE", -21040], [15, "DISNEY PLUS 888-905-7888", -1468]];
    for (let d = start; d <= today; d = addDays(d, 1)) {
      const dom = parts(d).d;
      const wd = new Date(dayNumber(d) * 86400000).getUTCDay();
      for (const [onDay, description, cents] of monthly) {
        if (dom === onDay) tx.push({ date: d, description, amountCents: description.startsWith("HYDRO") ? cents - Math.round((rand() - 0.5) * 1400) : cents });
      }
      const sincePay = diffDays(payday, d) % 14;
      if (sincePay === 0 && d < today) {
        tx.push({ date: d, description: "PAYROLL DEPOSIT PEPSICO CANADA", amountCents: 184522 });
        tx.push({ date: d, description: "INTERAC E-TRANSFER SENT RAFI", amountCents: -10000 });
      }
      if (sincePay === 11) tx.push({ date: d, description: "GOODLIFE FITNESS CLUBS", amountCents: -2499 });
      if (wd === 6) tx.push({ date: d, description: `LOBLAWS #${1021} OTTAWA ON`, amountCents: -(6800 + Math.round(rand() * 5200)) });
      if (wd === 3 && rand() < 0.5) tx.push({ date: d, description: "FOOD BASICS #873", amountCents: -(1800 + Math.round(rand() * 2600)) });
      if (wd >= 1 && wd <= 5 && rand() < 0.55) tx.push({ date: d, description: "TIM HORTONS #2214", amountCents: -(259 + Math.round(rand() * 6) * 88) });
      if (wd === 5 && rand() < 0.6) tx.push({ date: d, description: "UBER EATS TORONTO ON", amountCents: -(2200 + Math.round(rand() * 2100)) });
      if ((wd === 2 || wd === 6) && rand() < 0.42) tx.push({ date: d, description: "PETRO-CANADA 55123 OTTAWA", amountCents: -(4800 + Math.round(rand() * 2600)) });
      if (rand() < 0.07) tx.push({ date: d, description: ["AMZN MKTP CA", "CANADIAN TIRE #142", "SHOPPERS DRUG MART #0921", "CINEPLEX ODEON SOUTH KEYS", "DOLLARAMA #1187", "SHAWARMA PALACE OTTAWA"][Math.floor(rand() * 6)], amountCents: -(1200 + Math.round(rand() * 5800)) });
    }
    const prints = fingerprints(tx);
    const importId = await ctx.db.insert("imports", { userId, filename: "chequing-sample.csv", kind: "csv", added: tx.length, duplicates: 0, importedAt: Date.now() });
    for (let i = 0; i < tx.length; i++) {
      const t = tx[i];
      await ctx.db.insert("transactions", { userId, ...t, category: categorize(t.description, t.amountCents).category, pinned: false, fingerprint: prints[i], importId });
    }
  },
});

/** Deletes demo accounts older than a day. Runs every hour. */
export const cleanUp = internalMutation({
  args: {},
  handler: async (ctx) => {
    const cutoff = Date.now() - 24 * 60 * 60 * 1000;
    const old = await ctx.db.query("profiles").withIndex("by_demo", (q) => q.eq("demo", true).lt("createdAt", cutoff)).take(25);
    for (const p of old) await ctx.scheduler.runAfter(0, internal.account.purge, { userId: p.userId });
    return old.length;
  },
});

import { ConvexError, v } from "convex/values";
import type { Doc, Id } from "./_generated/dataModel";
import { mutation, query, type MutationCtx, type QueryCtx } from "./_generated/server";
import { nextPayday } from "./lib/dates";
import { planSplit, rollBills, type SplitBill, type SplitDebt } from "./lib/split";
import { cents, day, profileOf, requireProfile, requireUser } from "./util";

async function fundBalance(ctx: QueryCtx | MutationCtx, userId: Id<"users">): Promise<number> {
  const entries = await ctx.db.query("fundEntries").withIndex("by_user", (q) => q.eq("userId", userId)).take(5000);
  return entries.reduce((s, e) => s + e.amountCents, 0);
}

/** Everything the split needs, read once. */
async function load(ctx: QueryCtx | MutationCtx, userId: Id<"users">, profile: Doc<"profiles">) {
  const billDocs = await ctx.db.query("bills").withIndex("by_user", (q) => q.eq("userId", userId)).take(500);
  const debtDocs = await ctx.db.query("debts").withIndex("by_user", (q) => q.eq("userId", userId)).take(200);
  const bills: SplitBill[] = billDocs.map((b) => ({ id: b._id, name: b.name, amountCents: b.amountCents, nextDue: b.nextDue, cadence: b.cadence, anchorDay: b.anchorDay, autopay: b.autopay }));
  const debts: SplitDebt[] = debtDocs.map((d) => ({ id: d._id, person: d.person, remainingCents: d.amountCents - d.paidCents, perPayCents: d.perPayCents }));
  const balanceCents = await fundBalance(ctx, userId);
  const emergency = { balanceCents, targetCents: profile.emergencyTargetCents, perPayCents: profile.emergencyPerPayCents };
  return { bills, debts, debtDocs, emergency };
}

/**
 * The plan for the next paycheque, and a look at the one after it. This is the app's home screen.
 * `payCents` lets the plan screen try a different amount (a short week, overtime) before confirming.
 */
export const plan = query({
  args: { today: v.string(), payCents: v.optional(v.number()) },
  handler: async (ctx, args) => {
    const userId = await requireUser(ctx);
    const profile = await profileOf(ctx, userId);
    if (!profile) return null;
    const { bills, debts, debtDocs, emergency } = await load(ctx, userId, profile);
    const payCents = args.payCents !== undefined && Number.isInteger(args.payCents) && args.payCents >= 0 ? args.payCents : profile.payCents;
    const payday = profile.payday;
    const today = day(args.today, "Today");
    const after = nextPayday(payday, profile.payFrequency, profile.payAnchorDay);
    const split = planSplit({ payCents, today, payday, nextPayday: after, bills, debts, essentialsCents: profile.essentialsCents, emergency });

    // the paycheque after: bills rolled forward, debts and the fund as they'd stand once this plan is followed
    const afterThat = nextPayday(after, profile.payFrequency, profile.payAnchorDay);
    const paid = new Map(split.owed.map((o) => [o.debtId, o.amountCents]));
    const next = planSplit({
      payCents: profile.payCents, payday: after, nextPayday: afterThat,
      bills: rollBills(bills, after),
      debts: debts.map((d) => ({ ...d, remainingCents: d.remainingCents - (paid.get(d.id) ?? 0) })),
      essentialsCents: profile.essentialsCents,
      emergency: { ...emergency, balanceCents: emergency.balanceCents + split.emergencyCents },
    });

    const last = await ctx.db.query("paycheques").withIndex("by_user_date", (q) => q.eq("userId", userId)).order("desc").first();
    return {
      profile,
      payday, nextPayday: after, split,
      next: { payday: after, nextPayday: afterThat, split: next },
      owedTotalCents: debtDocs.reduce((s, d) => s + d.amountCents - d.paidCents, 0),
      peopleOwed: debtDocs.filter((d) => d.amountCents > d.paidCents).length,
      emergency,
      lastPaycheque: last,
    };
  },
});

/** Past paycheques and how each was split, newest first. */
export const history = query({
  args: {},
  handler: async (ctx) => {
    const userId = await requireUser(ctx);
    return await ctx.db.query("paycheques").withIndex("by_user_date", (q) => q.eq("userId", userId)).order("desc").take(12);
  },
});

/**
 * Payday: records the paycheque and how it was split, logs the payments to people you owe and the
 * emergency fund deposit, and moves on to the next payday. All in one transaction, so it can't half-happen.
 */
export const confirm = mutation({
  args: {
    today: v.string(),
    amountCents: v.number(),
    owed: v.array(v.object({ debtId: v.id("debts"), amountCents: v.number() })),
    emergencyCents: v.number(),
  },
  handler: async (ctx, args) => {
    const userId = await requireUser(ctx);
    const profile = await requireProfile(ctx, userId);
    const amount = cents(args.amountCents, "The paycheque", { min: 1 });
    const emergencyCents = cents(args.emergencyCents, "The emergency fund amount");
    const { bills, debts, debtDocs, emergency } = await load(ctx, userId, profile);
    const payday = profile.payday;
    const after = nextPayday(payday, profile.payFrequency, profile.payAnchorDay);
    const split = planSplit({ payCents: amount, today: day(args.today, "Today"), payday, nextPayday: after, bills, debts, essentialsCents: profile.essentialsCents, emergency });

    let owedCents = 0;
    const seen = new Set<string>();
    for (const o of args.owed) {
      const pay = cents(o.amountCents, "A payment");
      if (pay === 0) continue;
      const debt = debtDocs.find((d) => d._id === o.debtId);
      if (!debt || seen.has(o.debtId)) throw new ConvexError("That person is no longer on your list.");
      seen.add(o.debtId);
      if (pay > debt.amountCents - debt.paidCents) throw new ConvexError(`That's more than you still owe ${debt.person}.`);
      owedCents += pay;
      await ctx.db.insert("debtPayments", { userId, debtId: debt._id, amountCents: pay, paidOn: payday });
      await ctx.db.patch(debt._id, { paidCents: debt.paidCents + pay });
    }

    const freeCents = amount - split.billsCents - split.essentialsCents - owedCents - emergencyCents;
    if (freeCents < 0) throw new ConvexError("That adds up to more than the paycheque.");
    if (emergencyCents > 0) await ctx.db.insert("fundEntries", { userId, amountCents: emergencyCents, date: payday, note: "From your paycheque" });
    await ctx.db.insert("paycheques", { userId, date: payday, amountCents: amount, billsCents: split.billsCents, essentialsCents: split.essentialsCents, owedCents, emergencyCents, freeCents });
    await ctx.db.patch(profile._id, { payday: after });
    return { nextPayday: after };
  },
});

/** Changes the next payday without recording a paycheque, for when the date in the app is wrong. */
export const setPayday = mutation({
  args: { payday: v.string() },
  handler: async (ctx, { payday }) => {
    const userId = await requireUser(ctx);
    const profile = await requireProfile(ctx, userId);
    const date = day(payday, "Payday");
    await ctx.db.patch(profile._id, { payday: date, payAnchorDay: Number(date.slice(8, 10)) });
  },
});

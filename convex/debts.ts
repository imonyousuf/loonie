import { ConvexError, v } from "convex/values";
import { mutation, query } from "./_generated/server";
import { cents, day, owned, requireUser, roomFor, text } from "./util";

/** People you owe, with what's left and the payments so far. Settled debts come last. */
export const list = query({
  args: {},
  handler: async (ctx) => {
    const userId = await requireUser(ctx);
    const debts = await ctx.db.query("debts").withIndex("by_user", (q) => q.eq("userId", userId)).take(200);
    const payments = await ctx.db.query("debtPayments").withIndex("by_user", (q) => q.eq("userId", userId)).order("desc").take(1000);
    return debts
      .map((d) => ({ ...d, remainingCents: d.amountCents - d.paidCents, payments: payments.filter((p) => p.debtId === d._id).slice(0, 12) }))
      .sort((a, b) => Number(a.remainingCents === 0) - Number(b.remainingCents === 0) || b.remainingCents - a.remainingCents);
  },
});

const fields = { person: v.string(), note: v.string(), amountCents: v.number(), perPayCents: v.number() };

function clean(args: { person: string; note: string; amountCents: number; perPayCents: number }) {
  return {
    person: text(args.person, "The person's name", { max: 40 }),
    note: text(args.note, "The note", { max: 80, optional: true }),
    amountCents: cents(args.amountCents, "The amount", { min: 1 }),
    perPayCents: cents(args.perPayCents, "The amount per paycheque"),
  };
}

export const add = mutation({
  args: { ...fields, createdOn: v.string() },
  handler: async (ctx, args) => {
    const userId = await requireUser(ctx);
    await roomFor(ctx, userId, "debts", 100, "people");
    return await ctx.db.insert("debts", { userId, ...clean(args), paidCents: 0, createdOn: day(args.createdOn, "The date") });
  },
});

export const update = mutation({
  args: { id: v.id("debts"), ...fields },
  handler: async (ctx, { id, ...args }) => {
    const userId = await requireUser(ctx);
    const debt = await owned(ctx, userId, id);
    const next = clean(args);
    if (next.amountCents < debt.paidCents) throw new ConvexError("You've already paid back more than that.");
    await ctx.db.patch(id, next);
  },
});

export const remove = mutation({
  args: { id: v.id("debts") },
  handler: async (ctx, { id }) => {
    const userId = await requireUser(ctx);
    await owned(ctx, userId, id);
    for (const p of await ctx.db.query("debtPayments").withIndex("by_debt", (q) => q.eq("debtId", id)).take(2000)) await ctx.db.delete(p._id);
    await ctx.db.delete(id);
  },
});

/** Records money you paid back. It can't go past what's still owed. */
export const pay = mutation({
  args: { id: v.id("debts"), amountCents: v.number(), paidOn: v.string() },
  handler: async (ctx, { id, amountCents, paidOn }) => {
    const userId = await requireUser(ctx);
    const debt = await owned(ctx, userId, id);
    const amount = cents(amountCents, "The payment", { min: 1 });
    if (amount > debt.amountCents - debt.paidCents) throw new ConvexError("That's more than you still owe.");
    await ctx.db.insert("debtPayments", { userId, debtId: id, amountCents: amount, paidOn: day(paidOn, "The date") });
    await ctx.db.patch(id, { paidCents: debt.paidCents + amount });
  },
});

export const undoPayment = mutation({
  args: { paymentId: v.id("debtPayments") },
  handler: async (ctx, { paymentId }) => {
    const userId = await requireUser(ctx);
    const payment = await owned(ctx, userId, paymentId);
    const debt = await ctx.db.get(payment.debtId);
    if (debt && debt.userId === userId) await ctx.db.patch(debt._id, { paidCents: Math.max(0, debt.paidCents - payment.amountCents) });
    await ctx.db.delete(paymentId);
  },
});

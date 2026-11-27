import { v } from "convex/values";
import { mutation, query } from "./_generated/server";
import { advance, parts } from "./lib/dates";
import { cadence } from "./schema";
import { cents, day, owned, requireUser, roomFor, text } from "./util";

const fields = {
  name: v.string(),
  amountCents: v.number(),
  cadence,
  nextDue: v.string(),
  kind: v.union(v.literal("bill"), v.literal("subscription")),
  autopay: v.boolean(),
};

function clean(args: { name: string; amountCents: number; nextDue: string }) {
  const nextDue = day(args.nextDue, "The due date");
  return { name: text(args.name, "The name"), amountCents: cents(args.amountCents, "The amount", { min: 1 }), nextDue, anchorDay: parts(nextDue).d };
}

/** Your bills and subscriptions, soonest first. */
export const list = query({
  args: {},
  handler: async (ctx) => {
    const userId = await requireUser(ctx);
    const bills = await ctx.db.query("bills").withIndex("by_user", (q) => q.eq("userId", userId)).take(500);
    return bills.sort((a, b) => (a.nextDue < b.nextDue ? -1 : a.nextDue > b.nextDue ? 1 : a.name.localeCompare(b.name)));
  },
});

/** The last few payments you've marked, newest first. */
export const payments = query({
  args: {},
  handler: async (ctx) => {
    const userId = await requireUser(ctx);
    return await ctx.db.query("billPayments").withIndex("by_user_paidOn", (q) => q.eq("userId", userId)).order("desc").take(30);
  },
});

export const add = mutation({
  args: fields,
  handler: async (ctx, args) => {
    const userId = await requireUser(ctx);
    await roomFor(ctx, userId, "bills", 200, "bills");
    return await ctx.db.insert("bills", { userId, ...clean(args), cadence: args.cadence, kind: args.kind, autopay: args.autopay });
  },
});

export const update = mutation({
  args: { id: v.id("bills"), ...fields },
  handler: async (ctx, { id, ...args }) => {
    const userId = await requireUser(ctx);
    await owned(ctx, userId, id);
    await ctx.db.patch(id, { ...clean(args), cadence: args.cadence, kind: args.kind, autopay: args.autopay });
  },
});

export const remove = mutation({
  args: { id: v.id("bills") },
  handler: async (ctx, { id }) => {
    const userId = await requireUser(ctx);
    await owned(ctx, userId, id);
    await ctx.db.delete(id);
  },
});

/** Marks the bill's current due date as paid and moves it to the next one. A one-off bill is done after that. */
export const markPaid = mutation({
  args: { id: v.id("bills"), paidOn: v.string() },
  handler: async (ctx, { id, paidOn }) => {
    const userId = await requireUser(ctx);
    const bill = await owned(ctx, userId, id);
    const paymentId = await ctx.db.insert("billPayments", { userId, billId: id, name: bill.name, dueDate: bill.nextDue, paidOn: day(paidOn, "The date"), amountCents: bill.amountCents });
    const next = advance(bill.nextDue, bill.cadence, bill.anchorDay);
    if (next) await ctx.db.patch(id, { nextDue: next });
    else await ctx.db.delete(id);
    return { paymentId, nextDue: next };
  },
});

/** Takes back a payment marked by mistake: the bill returns to the date it was due. */
export const undoPaid = mutation({
  args: { paymentId: v.id("billPayments") },
  handler: async (ctx, { paymentId }) => {
    const userId = await requireUser(ctx);
    const payment = await owned(ctx, userId, paymentId);
    const bill = await ctx.db.get(payment.billId);
    if (bill && bill.userId === userId) {
      if (payment.dueDate < bill.nextDue) await ctx.db.patch(bill._id, { nextDue: payment.dueDate });
    } else {
      // a one-off bill is removed once paid, so undoing the payment brings it back
      await ctx.db.insert("bills", { userId, name: payment.name, amountCents: payment.amountCents, cadence: "once", nextDue: payment.dueDate, anchorDay: parts(payment.dueDate).d, kind: "bill", autopay: false });
    }
    await ctx.db.delete(paymentId);
  },
});

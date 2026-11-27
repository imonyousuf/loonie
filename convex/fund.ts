import { ConvexError, v } from "convex/values";
import { mutation, query } from "./_generated/server";
import { cents, day, owned, requireUser, text } from "./util";

/** The emergency fund: its balance and the latest money in and out. */
export const get = query({
  args: {},
  handler: async (ctx) => {
    const userId = await requireUser(ctx);
    const entries = await ctx.db.query("fundEntries").withIndex("by_user", (q) => q.eq("userId", userId)).order("desc").take(5000);
    return { balanceCents: entries.reduce((s, e) => s + e.amountCents, 0), entries: entries.slice(0, 20) };
  },
});

/** Adds money to the fund, or takes it out with a negative amount. The balance can't go below zero. */
export const add = mutation({
  args: { amountCents: v.number(), date: v.string(), note: v.string() },
  handler: async (ctx, args) => {
    const userId = await requireUser(ctx);
    const amount = cents(args.amountCents, "The amount", { min: -10_000_000_00 });
    if (amount === 0) throw new ConvexError("Enter an amount.");
    if (amount < 0) {
      const entries = await ctx.db.query("fundEntries").withIndex("by_user", (q) => q.eq("userId", userId)).take(5000);
      if (entries.reduce((s, e) => s + e.amountCents, 0) + amount < 0) throw new ConvexError("That's more than is in the fund.");
    }
    await ctx.db.insert("fundEntries", { userId, amountCents: amount, date: day(args.date, "The date"), note: text(args.note, "The note", { max: 80, optional: true }) });
  },
});

export const remove = mutation({
  args: { id: v.id("fundEntries") },
  handler: async (ctx, { id }) => {
    const userId = await requireUser(ctx);
    await owned(ctx, userId, id);
    await ctx.db.delete(id);
  },
});

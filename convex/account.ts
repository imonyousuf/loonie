import { v } from "convex/values";
import { internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { internalMutation, mutation, type MutationCtx } from "./_generated/server";
import { requireUser } from "./util";

/** Deletes your account and everything in it. The work happens in the background, in batches. */
export const remove = mutation({
  args: {},
  handler: async (ctx) => {
    const userId = await requireUser(ctx);
    await ctx.scheduler.runAfter(1500, internal.account.purge, { userId });
  },
});

const BATCH = 1500;

/** Deletes up to `left` rows a user owns from one table. Returns how many it deleted. */
async function clear(ctx: MutationCtx, userId: Id<"users">, left: number): Promise<number> {
  let n = 0;
  const drop = async (rows: { _id: Id<any> }[]) => { for (const r of rows) { await ctx.db.delete(r._id); n++; } };
  await drop(await ctx.db.query("transactions").withIndex("by_user_date", (q) => q.eq("userId", userId)).take(left - n));
  if (n < left) await drop(await ctx.db.query("billPayments").withIndex("by_user_paidOn", (q) => q.eq("userId", userId)).take(left - n));
  if (n < left) await drop(await ctx.db.query("paycheques").withIndex("by_user_date", (q) => q.eq("userId", userId)).take(left - n));
  for (const table of ["imports", "rules", "dismissed", "bills", "debts", "debtPayments", "fundEntries", "profiles"] as const) {
    if (n < left) await drop(await ctx.db.query(table).withIndex("by_user", (q) => q.eq("userId", userId)).take(left - n));
  }
  return n;
}

/** Removes every row a user owns, then their sign-in records, then the user. Reschedules itself until done. */
export const purge = internalMutation({
  args: { userId: v.id("users") },
  handler: async (ctx, { userId }) => {
    if ((await clear(ctx, userId, BATCH)) >= BATCH) {
      await ctx.scheduler.runAfter(0, internal.account.purge, { userId });
      return;
    }
    for (const session of await ctx.db.query("authSessions").withIndex("userId", (q) => q.eq("userId", userId)).take(200)) {
      for (const token of await ctx.db.query("authRefreshTokens").withIndex("sessionId", (q) => q.eq("sessionId", session._id)).take(500)) await ctx.db.delete(token._id);
      await ctx.db.delete(session._id);
    }
    for (const account of await ctx.db.query("authAccounts").withIndex("userIdAndProvider", (q) => q.eq("userId", userId)).take(20)) {
      for (const code of await ctx.db.query("authVerificationCodes").withIndex("accountId", (q) => q.eq("accountId", account._id)).take(50)) await ctx.db.delete(code._id);
      await ctx.db.delete(account._id);
    }
    if (await ctx.db.get(userId)) await ctx.db.delete(userId);
  },
});

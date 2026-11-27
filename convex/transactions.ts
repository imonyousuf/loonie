import { ConvexError, v } from "convex/values";
import type { Id } from "./_generated/dataModel";
import { mutation, query, type MutationCtx } from "./_generated/server";
import { categorize, isCategory, merchantKey, ruleMatches, type Rule } from "./lib/categories";
import { addDays, addMonths } from "./lib/dates";
import { detectRecurring } from "./lib/recurring";
import { cents, day, owned, requireUser, roomFor, text } from "./util";

const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;

/** One month of transactions, newest first, with totals by category. */
export const month = query({
  args: { month: v.string() },
  handler: async (ctx, args) => {
    const userId = await requireUser(ctx);
    if (!MONTH.test(args.month)) throw new ConvexError("That isn't a month.");
    const from = `${args.month}-01`, to = addMonths(from, 1);
    const rows = await ctx.db.query("transactions").withIndex("by_user_date", (q) => q.eq("userId", userId).gte("date", from).lt("date", to)).order("desc").take(3000);
    const byCategory = new Map<string, number>();
    let inCents = 0, outCents = 0;
    for (const t of rows) {
      // moving money between your own accounts isn't spending or income
      if (t.category === "Transfers") continue;
      if (t.amountCents > 0) inCents += t.amountCents;
      else { outCents -= t.amountCents; byCategory.set(t.category, (byCategory.get(t.category) ?? 0) - t.amountCents); }
    }
    return {
      transactions: rows,
      inCents, outCents,
      categories: [...byCategory].map(([category, cents]) => ({ category, cents })).sort((a, b) => b.cents - a.cents),
    };
  },
});

/** The first and last months that have transactions, so the screen knows how far back it can go. */
export const range = query({
  args: {},
  handler: async (ctx) => {
    const userId = await requireUser(ctx);
    const first = await ctx.db.query("transactions").withIndex("by_user_date", (q) => q.eq("userId", userId)).order("asc").first();
    const last = await ctx.db.query("transactions").withIndex("by_user_date", (q) => q.eq("userId", userId)).order("desc").first();
    return first && last ? { first: first.date.slice(0, 7), last: last.date.slice(0, 7) } : null;
  },
});

export const imports = query({
  args: {},
  handler: async (ctx) => {
    const userId = await requireUser(ctx);
    return await ctx.db.query("imports").withIndex("by_user", (q) => q.eq("userId", userId)).order("desc").take(30);
  },
});

/** Charges in your statements that repeat and aren't on your bills list yet. */
export const suggestions = query({
  args: { today: v.string() },
  handler: async (ctx, args) => {
    const userId = await requireUser(ctx);
    const since = addDays(day(args.today, "Today"), -400);
    const rows = await ctx.db.query("transactions").withIndex("by_user_date", (q) => q.eq("userId", userId).gte("date", since)).take(6000);
    const bills = await ctx.db.query("bills").withIndex("by_user", (q) => q.eq("userId", userId)).take(500);
    const dismissed = new Set((await ctx.db.query("dismissed").withIndex("by_user", (q) => q.eq("userId", userId)).take(500)).map((d) => d.key));
    const known = bills.map((b) => merchantKey(b.name));
    // weekly groceries and a daily coffee repeat too, but they aren't bills
    const everyday = new Set(["Transfers", "Groceries", "Eating out", "Gas & transit", "Shopping", "Fun", "Income"]);
    return detectRecurring(rows.filter((t) => !everyday.has(t.category)))
      .filter((g) => {
        const name = g.name.toLowerCase();
        // the same charge under your own name for it: "Phone" for BELL MOBILITY
        if (bills.some((b) => b.cadence === g.cadence && Math.abs(b.amountCents - g.amountCents) <= Math.max(100, g.amountCents * 0.05))) return false;
        // still current: nothing counts if the last charge is long past its next date
        if (addDays(g.nextDue, 21) < args.today) return false;
        if (dismissed.has(name)) return false;
        return !known.some((k) => k && (name.includes(k) || k.includes(name)));
      })
      .slice(0, 8);
  },
});

export const dismissSuggestion = mutation({
  args: { name: v.string() },
  handler: async (ctx, args) => {
    const userId = await requireUser(ctx);
    const key = text(args.name, "The name").toLowerCase();
    const existing = await ctx.db.query("dismissed").withIndex("by_user", (q) => q.eq("userId", userId)).take(500);
    if (!existing.some((d) => d.key === key) && existing.length < 500) await ctx.db.insert("dismissed", { userId, key });
  },
});

const item = v.object({ date: v.string(), description: v.string(), amountCents: v.number(), category: v.string(), fingerprint: v.string() });

/**
 * Saves a batch of transactions read from a statement in the browser. Anything already saved (same
 * fingerprint) is skipped, so importing a statement twice, or two that overlap, never doubles a transaction.
 * Big statements arrive as several batches under one import.
 */
export const importBatch = mutation({
  args: { importId: v.optional(v.id("imports")), filename: v.string(), kind: v.union(v.literal("csv"), v.literal("pdf")), items: v.array(item) },
  handler: async (ctx, args) => {
    const userId = await requireUser(ctx);
    if (args.items.length > 500) throw new ConvexError("Too many transactions in one batch.");
    let importId: Id<"imports">;
    let added = 0, duplicates = 0;
    if (args.importId) {
      const existing = await owned(ctx, userId, args.importId);
      importId = existing._id; added = existing.added; duplicates = existing.duplicates;
    } else {
      importId = await ctx.db.insert("imports", { userId, filename: text(args.filename, "The file name", { max: 120 }), kind: args.kind, added: 0, duplicates: 0, importedAt: Date.now() });
    }
    for (const t of args.items) {
      const date = day(t.date, "A transaction date");
      const amountCents = cents(t.amountCents, "A transaction amount", { min: -10_000_000_00 });
      const description = text(t.description, "A description", { max: 140 });
      const fingerprint = text(t.fingerprint, "A fingerprint", { max: 200 });
      if (amountCents === 0) continue;
      const dupe = await ctx.db.query("transactions").withIndex("by_user_fingerprint", (q) => q.eq("userId", userId).eq("fingerprint", fingerprint)).first();
      if (dupe) { duplicates++; continue; }
      await ctx.db.insert("transactions", { userId, date, description, amountCents, category: isCategory(t.category) ? t.category : "Other", pinned: false, fingerprint, importId });
      added++;
    }
    await ctx.db.patch(importId, { added, duplicates });
    return { importId, added, duplicates };
  },
});

/** Removes a statement's transactions, a batch at a time. Returns true when there are more to remove. */
export const removeImport = mutation({
  args: { id: v.id("imports") },
  handler: async (ctx, { id }) => {
    const userId = await requireUser(ctx);
    await owned(ctx, userId, id);
    const rows = await ctx.db.query("transactions").withIndex("by_import", (q) => q.eq("importId", id)).take(1000);
    for (const r of rows) await ctx.db.delete(r._id);
    if (rows.length === 1000) return true;
    await ctx.db.delete(id);
    return false;
  },
});

/** Applies a rule to the transactions you haven't categorized by hand. */
async function applyRule(ctx: MutationCtx, userId: Id<"users">, rule: Rule): Promise<number> {
  let changed = 0;
  const rows = await ctx.db.query("transactions").withIndex("by_user_date", (q) => q.eq("userId", userId)).order("desc").take(4000);
  for (const t of rows) {
    if (!t.pinned && t.category !== rule.category && ruleMatches(rule, t.description)) { await ctx.db.patch(t._id, { category: rule.category }); changed++; }
  }
  return changed;
}

/**
 * Sets one transaction's category. With `rule`, also remembers "anything containing these words goes in
 * this category" and applies it to the rest.
 */
export const setCategory = mutation({
  args: { id: v.id("transactions"), category: v.string(), rule: v.optional(v.string()) },
  handler: async (ctx, args) => {
    const userId = await requireUser(ctx);
    await owned(ctx, userId, args.id);
    if (!isCategory(args.category)) throw new ConvexError("That isn't a category.");
    await ctx.db.patch(args.id, { category: args.category, pinned: true });
    if (args.rule === undefined) return { changed: 0 };
    const match = text(args.rule, "The rule", { max: 60 }).toLowerCase();
    const mine = await ctx.db.query("rules").withIndex("by_user", (q) => q.eq("userId", userId)).take(400);
    const same = mine.find((r) => r.match === match);
    if (same) await ctx.db.patch(same._id, { category: args.category });
    else { await roomFor(ctx, userId, "rules", 300, "rules"); await ctx.db.insert("rules", { userId, match, category: args.category }); }
    return { changed: await applyRule(ctx, userId, { match, category: args.category }) };
  },
});

export const rules = query({
  args: {},
  handler: async (ctx) => {
    const userId = await requireUser(ctx);
    return await ctx.db.query("rules").withIndex("by_user", (q) => q.eq("userId", userId)).take(400);
  },
});

/** Removes a rule and re-sorts what it had caught, using your other rules and the starter list. */
export const removeRule = mutation({
  args: { id: v.id("rules") },
  handler: async (ctx, { id }) => {
    const userId = await requireUser(ctx);
    const rule = await owned(ctx, userId, id);
    await ctx.db.delete(id);
    const rest = (await ctx.db.query("rules").withIndex("by_user", (q) => q.eq("userId", userId)).take(400)).filter((r) => isCategory(r.category)) as unknown as Rule[];
    const rows = await ctx.db.query("transactions").withIndex("by_user_date", (q) => q.eq("userId", userId)).order("desc").take(4000);
    for (const t of rows) {
      if (t.pinned || !ruleMatches(rule, t.description)) continue;
      const category = categorize(t.description, t.amountCents, rest).category;
      if (category !== t.category) await ctx.db.patch(t._id, { category });
    }
  },
});

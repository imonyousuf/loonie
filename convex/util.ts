import { getAuthUserId } from "@convex-dev/auth/server";
import { ConvexError } from "convex/values";
import type { Doc, Id, TableNames } from "./_generated/dataModel";
import type { MutationCtx, QueryCtx } from "./_generated/server";
import { isISODate, type ISODate } from "./lib/dates";

/** The signed-in user's id. Every function that touches someone's data starts here. */
export async function requireUser(ctx: QueryCtx | MutationCtx): Promise<Id<"users">> {
  const userId = await getAuthUserId(ctx);
  if (!userId) throw new ConvexError("Sign in to continue.");
  return userId;
}

/** Loads a row and checks it belongs to this user. Someone else's row looks exactly like a missing one. */
export async function owned<T extends TableNames>(ctx: QueryCtx | MutationCtx, userId: Id<"users">, id: Id<T>): Promise<Doc<T>> {
  const doc = await ctx.db.get(id);
  if (!doc || (doc as { userId?: Id<"users"> }).userId !== userId) throw new ConvexError("That item no longer exists.");
  return doc;
}

const MAX_CENTS = 100_000_000_00; // a hundred million dollars is plenty

/** A whole number of cents within sane bounds. */
export function cents(value: number, what: string, opts: { min?: number; max?: number } = {}): number {
  const min = opts.min ?? 0, max = opts.max ?? MAX_CENTS;
  if (!Number.isFinite(value) || !Number.isInteger(value)) throw new ConvexError(`${what} must be an amount in dollars and cents.`);
  if (value < min) throw new ConvexError(min === 1 ? `${what} must be more than zero.` : `${what} can't be negative.`);
  if (value > max) throw new ConvexError(`${what} is too large.`);
  return value;
}

/** A trimmed, single-spaced string of a sensible length. */
export function text(value: string, what: string, opts: { max?: number; optional?: boolean } = {}): string {
  const s = value.replace(/\s+/g, " ").trim();
  if (!s && !opts.optional) throw new ConvexError(`${what} can't be empty.`);
  const max = opts.max ?? 60;
  if (s.length > max) throw new ConvexError(`${what} must be ${max} characters or fewer.`);
  return s;
}

export function day(value: string, what: string): ISODate {
  if (!isISODate(value)) throw new ConvexError(`${what} isn't a valid date.`);
  return value;
}

export async function profileOf(ctx: QueryCtx | MutationCtx, userId: Id<"users">): Promise<Doc<"profiles"> | null> {
  return await ctx.db.query("profiles").withIndex("by_user", (q) => q.eq("userId", userId)).unique();
}

export async function requireProfile(ctx: QueryCtx | MutationCtx, userId: Id<"users">): Promise<Doc<"profiles">> {
  const p = await profileOf(ctx, userId);
  if (!p) throw new ConvexError("Finish setting up first.");
  return p;
}

/** Stops one account from growing a table without limit. */
export async function roomFor(ctx: QueryCtx | MutationCtx, userId: Id<"users">, table: "bills" | "debts" | "rules", limit: number, what: string) {
  const rows = await ctx.db.query(table).withIndex("by_user", (q) => q.eq("userId", userId)).take(limit + 1);
  if (rows.length >= limit) throw new ConvexError(`You've reached the limit of ${limit} ${what}.`);
}

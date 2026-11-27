import { getAuthUserId } from "@convex-dev/auth/server";
import { ConvexError, v } from "convex/values";
import { mutation, query } from "./_generated/server";
import { parts } from "./lib/dates";
import { payFrequency } from "./schema";
import { cents, day, profileOf, requireProfile, requireUser, text } from "./util";

/** Who is signed in, and whether they've finished setting up. Null when signed out. */
export const me = query({
  args: {},
  handler: async (ctx) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) return null;
    const user = await ctx.db.get(userId);
    if (!user) return null;
    const profile = await profileOf(ctx, userId);
    return { email: user.email ?? null, guest: user.isAnonymous === true, profile };
  },
});

const settings = {
  name: v.string(),
  payCents: v.number(),
  payFrequency,
  payday: v.string(),
  essentialsCents: v.number(),
  emergencyTargetCents: v.number(),
  emergencyPerPayCents: v.number(),
};

function clean(args: { name: string; payCents: number; payday: string; essentialsCents: number; emergencyTargetCents: number; emergencyPerPayCents: number }) {
  const payday = day(args.payday, "Payday");
  return {
    name: text(args.name, "Your name", { max: 40 }),
    payCents: cents(args.payCents, "Your paycheque", { min: 1 }),
    payday,
    payAnchorDay: parts(payday).d,
    essentialsCents: cents(args.essentialsCents, "Essentials"),
    emergencyTargetCents: cents(args.emergencyTargetCents, "The emergency fund goal"),
    emergencyPerPayCents: cents(args.emergencyPerPayCents, "The emergency fund amount"),
  };
}

/** Onboarding: saves how you're paid and what you set aside. */
export const setUp = mutation({
  args: settings,
  handler: async (ctx, args) => {
    const userId = await requireUser(ctx);
    if (await profileOf(ctx, userId)) throw new ConvexError("You're already set up.");
    await ctx.db.insert("profiles", { userId, ...clean(args), payFrequency: args.payFrequency, demo: false, createdAt: Date.now() });
  },
});

export const update = mutation({
  args: settings,
  handler: async (ctx, args) => {
    const userId = await requireUser(ctx);
    const profile = await requireProfile(ctx, userId);
    await ctx.db.patch(profile._id, { ...clean(args), payFrequency: args.payFrequency });
  },
});

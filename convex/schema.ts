import { authTables } from "@convex-dev/auth/server";
import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";

export const cadence = v.union(v.literal("once"), v.literal("weekly"), v.literal("biweekly"), v.literal("monthly"), v.literal("quarterly"), v.literal("yearly"));
export const payFrequency = v.union(v.literal("weekly"), v.literal("biweekly"), v.literal("semimonthly"), v.literal("monthly"));

/* Money is whole cents. Dates of bills and paydays are "YYYY-MM-DD" strings (days, not instants).
   Every row carries its owner's userId, and every function checks it. */
export default defineSchema({
  ...authTables,

  profiles: defineTable({
    userId: v.id("users"),
    name: v.string(),
    payCents: v.number(),
    payFrequency,
    /** the next payday that hasn't been split yet */
    payday: v.string(),
    payAnchorDay: v.number(),
    /** groceries, gas, transit: what it takes to reach the next payday */
    essentialsCents: v.number(),
    emergencyTargetCents: v.number(),
    emergencyPerPayCents: v.number(),
    demo: v.boolean(),
    createdAt: v.number(),
  }).index("by_user", ["userId"]).index("by_demo", ["demo", "createdAt"]),

  bills: defineTable({
    userId: v.id("users"),
    name: v.string(),
    amountCents: v.number(),
    cadence,
    nextDue: v.string(),
    anchorDay: v.number(),
    kind: v.union(v.literal("bill"), v.literal("subscription")),
    autopay: v.boolean(),
  }).index("by_user", ["userId"]),

  billPayments: defineTable({
    userId: v.id("users"),
    billId: v.id("bills"),
    name: v.string(),
    dueDate: v.string(),
    paidOn: v.string(),
    amountCents: v.number(),
  }).index("by_user_paidOn", ["userId", "paidOn"]).index("by_bill", ["billId"]),

  debts: defineTable({
    userId: v.id("users"),
    person: v.string(),
    note: v.string(),
    amountCents: v.number(),
    /** paid back so far, kept in step with debtPayments */
    paidCents: v.number(),
    perPayCents: v.number(),
    createdOn: v.string(),
  }).index("by_user", ["userId"]),

  debtPayments: defineTable({
    userId: v.id("users"),
    debtId: v.id("debts"),
    amountCents: v.number(),
    paidOn: v.string(),
  }).index("by_debt", ["debtId"]).index("by_user", ["userId"]),

  /** money into (+) and out of (−) the emergency fund */
  fundEntries: defineTable({
    userId: v.id("users"),
    amountCents: v.number(),
    date: v.string(),
    note: v.string(),
  }).index("by_user", ["userId"]),

  paycheques: defineTable({
    userId: v.id("users"),
    date: v.string(),
    amountCents: v.number(),
    billsCents: v.number(),
    essentialsCents: v.number(),
    owedCents: v.number(),
    emergencyCents: v.number(),
    freeCents: v.number(),
  }).index("by_user_date", ["userId", "date"]),

  transactions: defineTable({
    userId: v.id("users"),
    date: v.string(),
    description: v.string(),
    amountCents: v.number(),
    category: v.string(),
    /** true once you've picked the category yourself, so re-running rules leaves it alone */
    pinned: v.boolean(),
    fingerprint: v.string(),
    importId: v.optional(v.id("imports")),
  }).index("by_user_date", ["userId", "date"]).index("by_user_fingerprint", ["userId", "fingerprint"]).index("by_import", ["importId"]),

  imports: defineTable({
    userId: v.id("users"),
    filename: v.string(),
    kind: v.union(v.literal("csv"), v.literal("pdf")),
    added: v.number(),
    duplicates: v.number(),
    importedAt: v.number(),
  }).index("by_user", ["userId"]),

  /** recurring charges you've said aren't bills, so they stop being suggested */
  dismissed: defineTable({
    userId: v.id("users"),
    key: v.string(),
  }).index("by_user", ["userId"]),

  rules: defineTable({
    userId: v.id("users"),
    match: v.string(),
    category: v.string(),
  }).index("by_user", ["userId"]),
});

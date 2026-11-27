import type { Category } from "../../convex/lib/categories";

/** One colour per spending category, used for dots and bars (never for text), so it reads in light and dark. */
export const CATEGORY_COLOR: Record<Category, string> = {
  "Income": "#18a06a", "Housing": "#3355e0", "Bills & utilities": "#6f8cff", "Subscriptions": "#7448dc",
  "Groceries": "#0fa37f", "Eating out": "#f0792b", "Gas & transit": "#0e9fb5", "Car": "#64748b",
  "Shopping": "#e0408c", "Health": "#e5484d", "Fun": "#f5b92e", "Travel": "#38bdf8",
  "Transfers": "#94a3b8", "Fees & interest": "#b45309", "Giving": "#84cc16", "Other": "#9aa3b8",
};
export const categoryColor = (c: string) => (CATEGORY_COLOR as Record<string, string>)[c] ?? CATEGORY_COLOR.Other;

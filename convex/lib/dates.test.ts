import { describe, expect, it } from "vitest";
import { addDays, addMonths, advance, diffDays, formatDate, isISODate, nextPayday, relativeDay, upcomingPayday } from "./dates";
import { formatMoney, parseMoney } from "./money";

describe("dates", () => {
  it("accepts real dates only", () => {
    expect(isISODate("2026-02-28")).toBe(true);
    expect(isISODate("2026-02-30")).toBe(false);
    expect(isISODate("2024-02-29")).toBe(true);
    expect(isISODate("26-2-1")).toBe(false);
  });

  it("adds days across months and years", () => {
    expect(addDays("2026-12-25", 14)).toBe("2027-01-08");
    expect(addDays("2026-03-01", -1)).toBe("2026-02-28");
    expect(diffDays("2026-03-01", "2026-02-01")).toBe(28);
  });

  it("keeps a bill due on the 31st on the last day of short months, then returns to the 31st", () => {
    const feb = addMonths("2026-01-31", 1, 31);
    expect(feb).toBe("2026-02-28");
    expect(addMonths(feb, 1, 31)).toBe("2026-03-31");
    expect(addMonths("2026-11-15", 3)).toBe("2027-02-15");
  });

  it("moves each cadence to its next due date", () => {
    expect(advance("2026-11-14", "weekly")).toBe("2026-11-21");
    expect(advance("2026-11-14", "biweekly")).toBe("2026-11-28");
    expect(advance("2026-11-30", "monthly", 30)).toBe("2026-12-30");
    expect(advance("2026-11-14", "quarterly")).toBe("2027-02-14");
    expect(advance("2024-02-29", "yearly", 29)).toBe("2025-02-28");
    expect(advance("2026-11-14", "once")).toBeNull();
  });

  it("finds the next payday for each pay schedule", () => {
    expect(nextPayday("2026-11-13", "weekly")).toBe("2026-11-20");
    expect(nextPayday("2026-11-13", "biweekly")).toBe("2026-11-27");
    expect(nextPayday("2026-01-31", "monthly", 31)).toBe("2026-02-28");
  });

  it("pays twice a month on two fixed days, pulling the second into short months", () => {
    expect(nextPayday("2026-01-15", "semimonthly", 15)).toBe("2026-01-30");
    expect(nextPayday("2026-01-30", "semimonthly", 15)).toBe("2026-02-15");
    expect(nextPayday("2026-02-15", "semimonthly", 15)).toBe("2026-02-28");
    expect(nextPayday("2026-02-28", "semimonthly", 15)).toBe("2026-03-15");
    expect(nextPayday("2026-03-01", "semimonthly", 1)).toBe("2026-03-16");
    expect(nextPayday("2026-03-16", "semimonthly", 16)).toBe("2026-04-01");
  });

  it("rolls an old payday forward to the next one coming", () => {
    expect(upcomingPayday("2026-09-04", "biweekly", "2026-11-10")).toBe("2026-11-13");
    expect(upcomingPayday("2026-11-13", "biweekly", "2026-11-13")).toBe("2026-11-13");
  });

  it("describes dates the way people say them", () => {
    expect(formatDate("2026-11-13", "2026-11-10")).toBe("Fri, Nov 13");
    expect(formatDate("2027-01-02", "2026-11-10")).toBe("Sat, Jan 2, 2027");
    expect(relativeDay("2026-11-13", "2026-11-10")).toBe("in 3 days");
    expect(relativeDay("2026-11-10", "2026-11-10")).toBe("today");
    expect(relativeDay("2026-11-08", "2026-11-10")).toBe("2 days ago");
  });
});

describe("money", () => {
  it("reads the ways banks write amounts", () => {
    expect(parseMoney("$1,234.56")).toBe(123456);
    expect(parseMoney("1234.5")).toBe(123450);
    expect(parseMoney("(12.00)")).toBe(-1200);
    expect(parseMoney("12.00-")).toBe(-1200);
    expect(parseMoney("12.00 CR")).toBe(-1200);
    expect(parseMoney("12.00CR")).toBe(-1200);
    expect(parseMoney("-$3")).toBe(-300);
    expect(parseMoney("$-3.10")).toBe(-310);
    expect(parseMoney("1.234,56")).toBe(123456);
    expect(parseMoney("0.00")).toBe(0);
  });

  it("rejects things that aren't amounts", () => {
    for (const s of ["", "abc", "12.345", "4500********1234", "2026-01-05", "-"]) expect(parseMoney(s)).toBeNull();
  });

  it("never loses a cent to floating point", () => {
    expect(parseMoney("0.29")).toBe(29);
    expect(parseMoney("1.15")).toBe(115);
    expect(parseMoney("4.35")).toBe(435);
    expect(parseMoney("1005.99")).toBe(100599);
  });

  it("formats cents as dollars", () => {
    expect(formatMoney(123456)).toBe("$1,234.56");
    expect(formatMoney(-500)).toBe("−$5.00");
    expect(formatMoney(120000, { trim: true })).toBe("$1,200");
    expect(formatMoney(5, { sign: true })).toBe("+$0.05");
  });
});

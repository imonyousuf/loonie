import { describe, expect, it } from "vitest";
import { categorize, merchantKey, ruleMatches } from "./categories";
import { parseCsv, readCsvStatement } from "./csvStatement";
import { fingerprints } from "./fingerprint";
import { readPdfStatement, type PdfLine } from "./pdfStatement";
import { detectRecurring } from "./recurring";
import { guessOrder, readDate, resolveDate } from "./statementDates";

const csv = (text: string, flip = false) => readCsvStatement(text, { fallbackYear: 2026, flip });

describe("reading CSV text", () => {
  it("handles quotes, doubled quotes, commas inside quotes and Windows line endings", () => {
    expect(parseCsv('a,"b, c","say ""hi"""\r\n1,2,3\r\n')).toEqual([["a", "b, c", 'say "hi"'], ["1", "2", "3"]]);
  });
  it("detects semicolons and tabs, and drops a byte-order mark and blank lines", () => {
    expect(parseCsv("﻿a;b\n\n1;2")).toEqual([["a", "b"], ["1", "2"]]);
    expect(parseCsv("a\tb\n1\t2")).toEqual([["a", "b"], ["1", "2"]]);
  });
});

describe("bank CSV layouts", () => {
  it("reads a file with a header and one signed amount column (RBC)", () => {
    const r = csv(`"Account Type","Account Number","Transaction Date","Cheque Number","Description 1","Description 2","CAD$","USD$"
Chequing,01234-5678901,11/3/2026,,"PAYROLL DEPOSIT","PEPSICO CANADA",1845.22,
Chequing,01234-5678901,11/4/2026,,"NETFLIX.COM","",-20.99,
Chequing,01234-5678901,11/13/2026,,"Interac purchase - 4411","LOBLAWS #1021",-86.4,`);
    expect(r.transactions).toEqual([
      { date: "2026-11-03", description: "PAYROLL DEPOSIT PEPSICO CANADA", amountCents: 184522 },
      { date: "2026-11-04", description: "NETFLIX.COM", amountCents: -2099 },
      { date: "2026-11-13", description: "Interac purchase - 4411 LOBLAWS #1021", amountCents: -8640 },
    ]);
    expect(r.skipped).toEqual([]);
  });

  it("reads a file with no header: date, description, withdrawal, deposit, balance (TD)", () => {
    const r = csv(`11/03/2026,PAYROLL DEP PEPSICO,,1845.22,2045.22
11/04/2026,NETFLIX.COM,20.99,,2024.23
11/05/2026,TIM HORTONS #2214,4.35,,2019.88
11/06/2026,E-TRANSFER RAFI,100.00,,1919.88`);
    expect(r.transactions.map((t) => t.amountCents)).toEqual([184522, -2099, -435, -10000]);
    expect(r.notes[0]).toMatch(/No header row/);
  });

  it("uses the running balance to tell which unlabelled column is money in", () => {
    // deposits listed before withdrawals: the balance gives it away
    const r = csv(`11/03/2026,PAYROLL,1845.22,,2045.22
11/04/2026,NETFLIX.COM,,20.99,2024.23
11/05/2026,TIM HORTONS,,4.35,2019.88`);
    expect(r.transactions.map((t) => t.amountCents)).toEqual([184522, -2099, -435]);
  });

  it("reads separate debit and credit columns named in a header (CIBC, BMO style)", () => {
    const r = csv(`Date,Description,Debit,Credit
2026-11-04,SPOTIFY P3A1,12.42,
2026-11-06,E-TRANSFER FROM SAM,,60.00`);
    expect(r.transactions).toEqual([
      { date: "2026-11-04", description: "SPOTIFY P3A1", amountCents: -1242 },
      { date: "2026-11-06", description: "E-TRANSFER FROM SAM", amountCents: 6000 },
    ]);
  });

  it("flips a card statement that lists purchases as positive numbers, and suggests it when it looks like one", () => {
    const text = `Date,Description,Amount
2026-11-01,UBER EATS,31.20
2026-11-02,SHELL 4471,62.00
2026-11-03,AMAZON.CA,18.07
2026-11-04,COSTCO,140.11
2026-11-05,PAYMENT THANK YOU,-400.00
2026-11-06,CINEPLEX,29.50`;
    expect(csv(text).notes.join(" ")).toMatch(/Purchases are listed as positive/);
    expect(csv(text, true).transactions.map((t) => t.amountCents)).toEqual([-3120, -6200, -1807, -14011, 40000, -2950]);
  });

  it("works out day-first dates when a day above 12 gives it away", () => {
    const r = csv(`Date,Details,Amount
13/11/2026,RENT,-1450.00
02/11/2026,HYDRO OTTAWA,-88.10`);
    expect(r.transactions.map((t) => t.date)).toEqual(["2026-11-13", "2026-11-02"]);
    expect(r.notes.join(" ")).toMatch(/day\/month\/year/);
  });

  it("reports rows it couldn't read instead of dropping them silently", () => {
    const r = csv(`Date,Description,Amount
2026-11-04,SPOTIFY,-12.42
not a date,SOMETHING,-5.00
2026-11-05,NO AMOUNT HERE,`);
    expect(r.transactions).toHaveLength(1);
    expect(r.skipped.map((s) => [s.line, s.reason])).toEqual([[3, "no date"], [4, "no amount"]]);
  });

  it("says so when a file isn't a statement", () => {
    expect(csv("hello,world\nfoo,bar").transactions).toEqual([]);
    expect(csv("hello,world\nfoo,bar").notes[0]).toMatch(/Couldn't find/);
  });
});

describe("statement dates", () => {
  it("reads the formats banks use", () => {
    const iso = (s: string) => { const d = readDate(s); return d && resolveDate(d, "mdy", 2026); };
    expect(iso("2026-01-05")).toBe("2026-01-05");
    expect(iso("20260105")).toBe("2026-01-05");
    expect(iso("01/05/2026")).toBe("2026-01-05");
    expect(iso("1/5/26")).toBe("2026-01-05");
    expect(iso("Jan 5, 2026")).toBe("2026-01-05");
    expect(iso("JAN05")).toBe("2026-01-05");
    expect(iso("5 Jan 2026")).toBe("2026-01-05");
    expect(iso("05-Jan-26")).toBe("2026-01-05");
    expect(iso("Sept. 9")).toBe("2026-09-09");
    expect(iso("02/30/2026")).toBeNull();
    expect(readDate("NETFLIX")).toBeNull();
  });
  it("defaults to month-first when nothing settles it", () => {
    expect(guessOrder([{ a: 3, b: 4 }])).toBe("mdy");
    expect(guessOrder([{ a: 3, b: 4 }, { a: 25, b: 4 }])).toBe("dmy");
  });
});

/** Builds a PDF line the way pdf.js reports text: pieces at x positions, 5 units per character. */
const line = (page: number, y: number, ...cells: [number, string][]): PdfLine => ({ page, y, items: cells.map(([x, str]) => ({ x, w: str.length * 5, h: 9, str })) });
/** a number right-aligned at `right` */
const num = (right: number, s: string): [number, string] => [right - s.length * 5, s];
const pdf = (lines: PdfLine[]) => readPdfStatement(lines, { today: "2026-02-10" });

describe("bank PDF statements", () => {
  const chequing: PdfLine[] = [
    line(1, 40, [40, "Your chequing account statement"]),
    line(1, 55, [40, "From December 12, 2025 to January 13, 2026"]),
    line(1, 100, [40, "Date"], [90, "Description"], num(380, "Withdrawals ($)"), num(460, "Deposits ($)"), num(540, "Balance ($)")),
    line(1, 115, [40, "Dec 12"], [90, "Opening balance"], num(540, "1,204.11")),
    line(1, 130, [40, "Dec 15"], [90, "Payroll Deposit PEPSICO"], num(460, "1,845.22"), num(540, "3,049.33")),
    line(1, 145, [90, "Interac purchase LOBLAWS"], num(380, "86.40")),
    line(1, 160, [90, "e-Transfer sent RAFI"], num(380, "100.00"), num(540, "2,862.93")),
    line(1, 175, [40, "Jan 2"], [90, "Rent"], num(380, "1,450.00"), num(540, "1,412.93")),
    line(1, 190, [40, "Jan 5"], [90, "Monthly fee"], num(380, "4.00"), num(540, "1,408.93")),
    line(1, 215, [40, "Closing balance"], num(540, "1,408.93")),
    line(1, 700, [40, "Page 1 of 1"]),
  ];

  it("tells withdrawals from deposits by the column each number sits under", () => {
    expect(pdf(chequing).transactions).toEqual([
      { date: "2025-12-15", description: "Payroll Deposit PEPSICO", amountCents: 184522 },
      { date: "2025-12-15", description: "Interac purchase LOBLAWS", amountCents: -8640 },
      { date: "2025-12-15", description: "e-Transfer sent RAFI", amountCents: -10000 },
      { date: "2026-01-02", description: "Rent", amountCents: -145000 },
      { date: "2026-01-05", description: "Monthly fee", amountCents: -400 },
    ]);
  });

  it("puts December in last year when the statement ends in January", () => {
    expect(pdf(chequing).transactions[0].date).toBe("2025-12-15");
    expect(pdf(chequing).notes.join(" ")).toMatch(/2026-01/);
  });

  it("reuses the date above for rows that don't repeat it, and skips balance and page lines", () => {
    const t = pdf(chequing).transactions;
    expect(t.filter((x) => x.date === "2025-12-15")).toHaveLength(3);
    expect(t.some((x) => /balance|page/i.test(x.description))).toBe(false);
  });

  it("handles a whole line arriving as one piece of text", () => {
    const merged: PdfLine[] = [
      { page: 1, y: 100, items: [{ x: 40, w: 500, h: 9, str: "Date        Description                              Withdrawals      Deposits       Balance" }] },
      line(1, 115, [40, "Jan 05"], [90, "NETFLIX.COM"], num(388, "20.99"), num(540, "979.01")),
      line(1, 130, [40, "Jan 06"], [90, "REFUND AMAZON"], num(464, "15.00"), num(540, "994.01")),
    ];
    expect(pdf(merged).transactions.map((t) => t.amountCents)).toEqual([-2099, 1500]);
  });

  it("reads a card statement: two dates, spending as plain numbers, payments marked CR or minus", () => {
    const card: PdfLine[] = [
      line(1, 50, [40, "Statement date: Feb 3, 2026"]),
      line(1, 100, [40, "Trans"], [80, "Post"], [130, "Description"], num(540, "Amount ($)")),
      line(1, 115, [40, "Jan 28"], [80, "Jan 29"], [130, "UBER EATS TORONTO ON"], num(540, "31.20")),
      line(1, 130, [40, "Jan 30"], [80, "Jan 31"], [130, "PAYMENT - THANK YOU"], num(540, "400.00CR")),
      line(1, 145, [40, "Feb 01"], [80, "Feb 02"], [130, "SHELL C04471"], [200, "OTTAWA"], num(540, "-12.50")),
      line(1, 160, [130, "Total new charges"], num(540, "31.20")),
    ];
    expect(pdf(card).transactions).toEqual([
      { date: "2026-01-28", description: "UBER EATS TORONTO ON", amountCents: -3120 },
      { date: "2026-01-30", description: "PAYMENT - THANK YOU", amountCents: 40000 },
      { date: "2026-02-01", description: "SHELL C04471 OTTAWA", amountCents: 1250 },
    ]);
  });

  it("falls back on the running balance when there are no column headings", () => {
    const bare: PdfLine[] = [
      line(1, 100, [40, "Opening balance"], num(540, "500.00")),
      line(1, 115, [40, "01/05"], [90, "COFFEE"], num(420, "4.35"), num(540, "495.65")),
      line(1, 130, [40, "01/06"], [90, "E-TRANSFER FROM SAM"], num(420, "60.00"), num(540, "555.65")),
    ];
    const r = pdf(bare);
    expect(r.transactions.map((t) => [t.date, t.amountCents])).toEqual([["2026-01-05", -435], ["2026-01-06", 6000]]);
    expect(r.notes.join(" ")).toMatch(/running balance/);
  });

  it("joins a description that wraps onto a second line", () => {
    const wrapped: PdfLine[] = [
      line(1, 100, [40, "Date"], [90, "Description"], num(380, "Withdrawals"), num(460, "Deposits")),
      line(1, 115, [40, "Jan 05"], [90, "PREAUTHORIZED DEBIT"], num(380, "64.99")),
      line(1, 126, [90, "BELL MOBILITY"]),
      line(1, 180, [90, "Thank you for banking with us"]),
    ];
    expect(pdf(wrapped).transactions).toEqual([{ date: "2026-01-05", description: "PREAUTHORIZED DEBIT BELL MOBILITY", amountCents: -6499 }]);
  });

  it("explains itself when a PDF has no text (a scan)", () => {
    expect(pdf([]).notes[0]).toMatch(/Scanned statements can't be read/);
  });
});

describe("categories", () => {
  it("matches keywords as whole words, ignoring case", () => {
    expect(ruleMatches({ match: "rent" }, "RENT PAYMENT NOV")).toBe(true);
    expect(ruleMatches({ match: "rent" }, "CURRENT ACCOUNT")).toBe(false);
    expect(ruleMatches({ match: "tim hortons" }, "TIMHORTONS #2214")).toBe(true);
    expect(ruleMatches({ match: "  " }, "anything")).toBe(false);
  });

  it("sorts everyday merchants with the starter rules", () => {
    const cat = (d: string, cents = -1000) => categorize(d, cents).category;
    expect(cat("NETFLIX.COM 866-579-7172")).toBe("Subscriptions");
    expect(cat("LOBLAWS #1021 OTTAWA")).toBe("Groceries");
    expect(cat("UBER EATS TORONTO")).toBe("Eating out");
    expect(cat("UBER TRIP HELP.UBER.COM")).toBe("Gas & transit");
    expect(cat("PETRO-CANADA 55123")).toBe("Gas & transit");
    expect(cat("AMAZON PRIME MEMBER")).toBe("Subscriptions");
    expect(cat("AMZN MKTP CA")).toBe("Shopping");
    expect(cat("PAYROLL DEPOSIT PEPSICO", 184522)).toBe("Income");
    expect(cat("INTERAC E-TRANSFER RAFI")).toBe("Transfers");
    expect(cat("SOMETHING NEW")).toBe("Other");
  });

  it("doesn't call spending income just because of a word in it", () => {
    expect(categorize("SALARY SUSHI BAR", -2400).category).toBe("Eating out");
  });

  it("lets your own rules win, and says which rule decided", () => {
    expect(categorize("COSTCO GAS W1234", -6000).category).toBe("Groceries");
    expect(categorize("COSTCO GAS W1234", -6000, [{ match: "costco gas", category: "Gas & transit" }])).toEqual({ category: "Gas & transit", by: "yours", match: "costco gas" });
  });

  it("boils a messy description down to the merchant", () => {
    expect(merchantKey("NETFLIX.COM 866-579-7172 ON")).toBe("netflix.com");
    expect(merchantKey("Netflix.com")).toBe("netflix.com");
    expect(merchantKey("POS PURCHASE TIM HORTONS #2214 OTTAWA ON")).toBe("tim hortons");
    expect(merchantKey("SPOTIFY P3A1B2C3")).toBe("spotify");
  });
});

describe("spotting recurring charges", () => {
  const monthly = (name: string, cents: number, day: string) => ["2026-08", "2026-09", "2026-10", "2026-11"].map((m) => ({ date: `${m}-${day}`, description: name, amountCents: cents }));

  it("finds a monthly subscription and says when it's next due", () => {
    const [g] = detectRecurring(monthly("NETFLIX.COM 866-579-7172", -2099, "04"));
    expect(g).toMatchObject({ name: "Netflix.com", amountCents: 2099, cadence: "monthly", lastDate: "2026-11-04", nextDue: "2026-12-04", count: 4 });
  });

  it("allows a bill whose amount moves a little, and a charge that lands a day or two off", () => {
    const hydro = [["2026-08-12", -8810], ["2026-09-14", -9340], ["2026-10-13", -8120], ["2026-11-12", -8600]].map(([date, c]) => ({ date: date as string, description: "HYDRO OTTAWA", amountCents: c as number }));
    expect(detectRecurring(hydro)[0]).toMatchObject({ name: "Hydro", cadence: "monthly", amountCents: 8705 });
  });

  it("keeps two prices from one merchant apart", () => {
    const g = detectRecurring([...monthly("BELL CANADA", -8500, "02"), ...monthly("BELL CANADA", -5500, "18")]);
    expect(g.map((x) => x.amountCents)).toEqual([8500, 5500]);
  });

  it("ignores everyday spending, money coming in, and one-offs", () => {
    const coffee = ["03", "04", "07", "11", "12", "19", "25"].map((d) => ({ date: `2026-11-${d}`, description: "TIM HORTONS #2214", amountCents: -435 }));
    const pay = monthly("PAYROLL DEPOSIT", 184522, "15");
    expect(detectRecurring([...coffee, ...pay, { date: "2026-11-09", description: "IKEA OTTAWA", amountCents: -21900 }])).toEqual([]);
  });

  it("needs three charges before calling something biweekly", () => {
    const two = [{ date: "2026-11-01", description: "GYM", amountCents: -1200 }, { date: "2026-11-15", description: "GYM", amountCents: -1200 }];
    expect(detectRecurring(two)).toEqual([]);
    expect(detectRecurring([...two, { date: "2026-11-29", description: "GYM", amountCents: -1200 }])[0]).toMatchObject({ cadence: "biweekly", nextDue: "2026-12-13" });
  });
});

describe("telling repeat imports apart", () => {
  it("gives the same transaction the same fingerprint however the bank spaces it", () => {
    const [a] = fingerprints([{ date: "2026-11-04", description: "NETFLIX.COM  866", amountCents: -2099 }]);
    const [b] = fingerprints([{ date: "2026-11-04", description: "netflix.com 866", amountCents: -2099 }]);
    expect(a).toBe(b);
  });
  it("keeps two identical purchases on one day as two", () => {
    const t = { date: "2026-11-04", description: "TIM HORTONS", amountCents: -435 };
    const f = fingerprints([t, t]);
    expect(new Set(f).size).toBe(2);
    expect(f[1]).toMatch(/#2$/);
  });
});

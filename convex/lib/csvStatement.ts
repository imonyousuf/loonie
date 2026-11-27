/* Bank statement CSVs. Every bank lays its file out differently (some have no header row at all), so this
   works out which column is the date, the description and the money by looking at what's in them. */

import type { ISODate } from "./dates";
import { parseMoney } from "./money";
import { guessOrder, readDate, resolveDate, type LooseDate } from "./statementDates";

export interface ParsedTransaction { date: ISODate; description: string; amountCents: number }
export interface StatementResult {
  transactions: ParsedTransaction[];
  /** rows that looked like data but couldn't be read, with the reason */
  skipped: { line: number; text: string; reason: string }[];
  /** how the file was understood, to show the person before they save */
  notes: string[];
}

/** Splits CSV text into rows of cells: quoted cells, doubled quotes, and commas, semicolons or tabs between cells. */
export function parseCsv(text: string): string[][] {
  const src = text.replace(/^﻿/, "");
  const firstLines = src.split(/\r?\n/).slice(0, 10).join("\n");
  const count = (ch: string) => firstLines.split(ch).length - 1;
  const delim = count("\t") > count(",") && count("\t") > count(";") ? "\t" : count(";") > count(",") ? ";" : ",";
  const rows: string[][] = [];
  let row: string[] = [], cell = "", quoted = false;
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (quoted) {
      if (ch === '"') { if (src[i + 1] === '"') { cell += '"'; i++; } else quoted = false; }
      else cell += ch;
    } else if (ch === '"' && cell.trim() === "") { quoted = true; cell = ""; }
    else if (ch === delim) { row.push(cell.trim()); cell = ""; }
    else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && src[i + 1] === "\n") i++;
      row.push(cell.trim()); cell = "";
      if (row.some((c) => c !== "")) rows.push(row);
      row = [];
    } else cell += ch;
  }
  row.push(cell.trim());
  if (row.some((c) => c !== "")) rows.push(row);
  return rows;
}

const HEAD = {
  date: /^(transaction |trans\.? |posting |posted |effective )?date( posted| de transaction)?$|^date$/i,
  description: /description|details|payee|merchant|memo|narrative|transaction$|^name$|libell/i,
  amount: /^(amount|cad\$?|montant|transaction amount|amount \(cad\))$/i,
  debit: /debit|withdraw|money out|paid out|retrait|d[ée]bit/i,
  credit: /credit|deposit|money in|paid in|d[ée]p[oô]t|cr[ée]dit/i,
  balance: /balance|solde/i,
  ignore: /account|card|cheque|check num|usd|type|category|currency|reference|ref\.?$|number|#/i,
};

interface Columns { date: number; description: number[]; amount?: number; debit?: number; credit?: number; headerRow: number }

function fromHeader(rows: string[][]): Columns | null {
  for (let r = 0; r < Math.min(rows.length, 12); r++) {
    const cells = rows[r].map((c) => c.toLowerCase().trim());
    const find = (re: RegExp, not?: RegExp) => cells.findIndex((c) => re.test(c) && !(not && not.test(c)));
    const date = find(HEAD.date);
    if (date < 0) continue;
    const amount = find(HEAD.amount);
    const debit = find(HEAD.debit, /card|date/);
    const credit = cells.findIndex((c, i) => i !== debit && HEAD.credit.test(c) && !/card|date/.test(c));
    if (amount < 0 && debit < 0 && credit < 0) continue;
    const description = cells.map((c, i) => (HEAD.description.test(c) && i !== date && i !== amount && i !== debit && i !== credit ? i : -1)).filter((i) => i >= 0);
    return { date, description, amount: amount >= 0 ? amount : undefined, debit: debit >= 0 ? debit : undefined, credit: credit >= 0 ? credit : undefined, headerRow: r };
  }
  return null;
}

/** No header row (TD and Tangerine do this): find the date, text and money columns from what the cells hold. */
function fromContent(rows: string[][]): Columns | null {
  const width = Math.max(...rows.map((r) => r.length));
  const sample = rows.slice(0, 40);
  const share = (col: number, test: (c: string) => boolean) => {
    const filled = sample.map((r) => r[col] ?? "").filter((c) => c !== "");
    return filled.length ? filled.filter(test).length / sample.length : 0;
  };
  const isDate = (c: string) => readDate(c) !== null;
  const isMoney = (c: string) => parseMoney(c) !== null && /\d/.test(c);
  const cols = Array.from({ length: width }, (_, i) => i);
  const date = cols.find((i) => share(i, isDate) > 0.8);
  if (date === undefined) return null;
  const money = cols.filter((i) => i !== date && share(i, isMoney) > 0.15 && sample.every((r) => !r[i] || isMoney(r[i])));
  const text = cols.filter((i) => i !== date && !money.includes(i) && share(i, (c) => /[a-z]{2}/i.test(c)) > 0.5);
  if (!money.length || !text.length) return null;
  // the longest text column is the description; short ones are codes ("DEBIT", "POS")
  const avg = (i: number) => sample.reduce((s, r) => s + (r[i] ?? "").length, 0) / sample.length;
  const description = [text.reduce((a, b) => (avg(b) > avg(a) ? b : a))];
  const full = money.filter((i) => share(i, isMoney) > 0.95);
  // date, description, debit, credit, balance: two half-empty money columns, then maybe a full one
  const partial = money.filter((i) => !full.includes(i));
  if (partial.length >= 2) {
    // banks put withdrawals before deposits; a running balance column, when there is one, confirms or corrects that
    const swap = full.length > 0 && balanceSaysSwap(rows, partial[0], partial[1], full[full.length - 1]);
    return { date, description, debit: swap ? partial[1] : partial[0], credit: swap ? partial[0] : partial[1], headerRow: -1 };
  }
  if (full.length >= 1) return { date, description, amount: full[0], headerRow: -1 };
  return { date, description, amount: money[0], headerRow: -1 };
}

/** Checks two money columns against the running balance: does the balance fall when the first column has a number? */
function balanceSaysSwap(rows: string[][], first: number, second: number, balance: number): boolean {
  let asGuessed = 0, swapped = 0;
  const cents = (r: string[], c: number) => parseMoney(r[c] ?? "");
  for (let i = 1; i < rows.length; i++) {
    const b0 = cents(rows[i - 1], balance), b1 = cents(rows[i], balance);
    if (b0 === null || b1 === null) continue;
    // files run oldest-first or newest-first, so test the change against both neighbours
    for (const [row, delta] of [[rows[i], b1 - b0], [rows[i - 1], b0 - b1]] as const) {
      const out = cents(row, first), inn = cents(row, second);
      if (out && Math.abs(delta + Math.abs(out)) <= 1) asGuessed++;
      if (out && Math.abs(delta - Math.abs(out)) <= 1) swapped++;
      if (inn && Math.abs(delta - Math.abs(inn)) <= 1) asGuessed++;
      if (inn && Math.abs(delta + Math.abs(inn)) <= 1) swapped++;
    }
  }
  return swapped > asGuessed;
}

/**
 * Reads a bank's CSV export into transactions. Money out is negative, money in is positive.
 * `flip` is for card statements that list purchases as positive numbers.
 */
export function readCsvStatement(text: string, opts: { fallbackYear: number; flip?: boolean }): StatementResult {
  const rows = parseCsv(text);
  const notes: string[] = [];
  const skipped: StatementResult["skipped"] = [];
  if (!rows.length) return { transactions: [], skipped, notes: ["The file is empty."] };
  const cols = fromHeader(rows) ?? fromContent(rows);
  if (!cols) return { transactions: [], skipped, notes: ["Couldn't find a date column and an amount column in this file."] };
  notes.push(cols.headerRow >= 0 ? "Found the columns from the header row." : "No header row, so the columns were worked out from their contents.");

  const data = rows.slice(cols.headerRow + 1).map((cells, i) => ({ cells, line: cols.headerRow + 2 + i }));
  const loose: (LooseDate | null)[] = data.map((r) => readDate(r.cells[cols.date] ?? ""));
  const order = guessOrder(loose.filter((d): d is LooseDate => d !== null));
  const descCols = cols.description.length ? cols.description : rows[0].map((_, i) => i).filter((i) => i !== cols.date && i !== cols.amount && i !== cols.debit && i !== cols.credit);

  const out: ParsedTransaction[] = [];
  data.forEach((r, i) => {
    const textOf = r.cells.join(", ");
    const l = loose[i];
    if (!l) { if (r.cells.filter(Boolean).length > 1) skipped.push({ line: r.line, text: textOf, reason: "no date" }); return; }
    const date = resolveDate(l, order, opts.fallbackYear);
    if (!date) { skipped.push({ line: r.line, text: textOf, reason: "date not understood" }); return; }
    let cents: number | null = null;
    if (cols.amount !== undefined) cents = parseMoney(r.cells[cols.amount] ?? "");
    if (cents === null && (cols.debit !== undefined || cols.credit !== undefined)) {
      const debit = cols.debit !== undefined ? parseMoney(r.cells[cols.debit] ?? "") : null;
      const credit = cols.credit !== undefined ? parseMoney(r.cells[cols.credit] ?? "") : null;
      if (debit !== null && debit !== 0) cents = -Math.abs(debit);
      else if (credit !== null && credit !== 0) cents = Math.abs(credit);
      else if (debit === 0 || credit === 0) cents = 0;
    }
    if (cents === null) { skipped.push({ line: r.line, text: textOf, reason: "no amount" }); return; }
    if (cents === 0) return;
    const description = descCols.map((c) => r.cells[c] ?? "").filter(Boolean).join(" ").replace(/\s+/g, " ").trim() || "(no description)";
    out.push({ date, description, amountCents: opts.flip ? -cents : cents });
  });

  // A lone amount column on a card statement lists purchases as positive. If nearly everything is positive, say so.
  if (cols.amount !== undefined && out.length >= 5) {
    const positive = out.filter((t) => t.amountCents > 0).length / out.length;
    if (positive > 0.8) notes.push(opts.flip ? "Amounts were flipped: this file lists purchases as positive numbers." : "Most amounts are positive. If this is a credit card statement, turn on \"Purchases are listed as positive\".");
  }
  if (order === "dmy") notes.push("Dates were read as day/month/year.");
  return { transactions: out, skipped, notes };
}

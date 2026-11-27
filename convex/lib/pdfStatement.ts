/* Bank statement PDFs. A PDF is just words at positions, so this rebuilds the table from them: it finds
   the column headings ("Withdrawals", "Deposits", "Balance") and uses where each number sits on the line to
   tell money out from money in. Where there are no headings it falls back on the running balance. */

import type { ISODate } from "./dates";
import type { ParsedTransaction, StatementResult } from "./csvStatement";
import { parseMoney } from "./money";
import { guessOrder, monthNumber, readDate, resolveDate, type LooseDate } from "./statementDates";

/** One piece of text on a page, with its left edge, width and height in page units. */
export interface PdfItem { x: number; w: number; h?: number; str: string }
/** The text on one visual line of a page, left to right. `y` grows down the page. */
export interface PdfLine { page: number; y: number; items: PdfItem[] }

interface Token { str: string; x: number; right: number; h: number }
type ColumnKind = "out" | "in" | "amount" | "balance";
interface Column { kind: ColumnKind; x: number; right: number }

const MONEY = /^\(?[-+]?\$?(\d{1,3}(,\d{3})+|\d+)\.\d{2}\)?(-|CR|DR)?$/i;
const HEADINGS: [ColumnKind, RegExp][] = [
  ["out", /^(withdrawals?|debits?|retraits?|d[ée]bits?|paid out|money out)$/i],
  ["in", /^(deposits?|credits?|d[ée]p[oô]ts?|cr[ée]dits?|paid in|money in)$/i],
  ["amount", /^(amount|montant)$/i],
  ["balance", /^(balance|solde)$/i],
];
/** summary rows that can carry a date, like "Jan 2 Opening balance" */
const SUMMARY_ROW = /^(opening balance|closing balance|previous balance|new balance|balance forward|balance brought|total|sub-?total|solde)/i;
const NOT_A_TRANSACTION = /^(opening|closing|previous|new|total|totals|sub-?total|balance|solde|minimum|credit limit|available|interest rate|annual|page|continued|statement|account|your|summary|payment due|amount due)\b/i;

/** Splits each text item into words, estimating where each word sits inside its item. */
function tokens(line: PdfLine): Token[] {
  const out: Token[] = [];
  for (const it of line.items) {
    const len = it.str.length;
    if (!len) continue;
    const re = /\S+/g;
    let m: RegExpExecArray | null;
    while ((m = re.exec(it.str))) {
      out.push({ str: m[0], x: it.x + (it.w * m.index) / len, right: it.x + (it.w * (m.index + m[0].length)) / len, h: it.h ?? 10 });
    }
  }
  return out.sort((a, b) => a.x - b.x);
}

/** Column headings on a line, if it is a table's heading row. Two-word headings like "Paid out" are joined first. */
function headings(all: Token[]): Column[] | null {
  // "Amount ($)" and "Withdrawals($)" are just "Amount" and "Withdrawals"
  const toks = all.filter((t) => !/^\(?(\$|CAD)\)?$/i.test(t.str)).map((t) => ({ ...t, str: t.str.replace(/\((\$|CAD)\)$/i, "") }));
  const cols: Column[] = [];
  let hasDate = false, hasText = false;
  for (let i = 0; i < toks.length; i++) {
    const t = toks[i], next = toks[i + 1];
    const one = t.str.replace(/[:*]/g, "");
    const two = next ? `${one} ${next.str.replace(/[:*]/g, "")}` : "";
    if (/^date$/i.test(one)) hasDate = true;
    if (/^(description|details|transaction|transactions|activity|particulars)$/i.test(one)) hasText = true;
    let found = false;
    for (const [kind, re] of HEADINGS) {
      if (two && re.test(two) && two.includes(" ")) { cols.push({ kind, x: t.x, right: next.right }); i++; found = true; break; }
    }
    if (found) continue;
    for (const [kind, re] of HEADINGS) {
      if (re.test(one)) { cols.push({ kind, x: t.x, right: t.right }); break; }
    }
  }
  const money = cols.filter((c, i) => cols.findIndex((d) => d.kind === c.kind) === i);
  if (!money.length || toks.length > 14) return null;
  if (money.length >= 2 || ((hasDate || hasText) && money.length >= 1)) return money;
  return null;
}

/** Which column a number belongs to: numbers are right-aligned under their heading. */
function columnOf(t: Token, cols: Column[]): ColumnKind | null {
  let best: Column | null = null, bestGap = Infinity;
  for (const c of cols) {
    const gap = Math.min(Math.abs(t.right - c.right), Math.abs((t.x + t.right) / 2 - (c.x + c.right) / 2));
    if (gap < bestGap) { bestGap = gap; best = c; }
  }
  return best && bestGap <= 46 ? best.kind : null;
}

/** A date at the start of a line: "Jan 5", "5 Jan", "Jan 5, 2026", "01/05", "JAN05". Returns how many words it used. */
function leadingDate(toks: Token[], from: number): { date: LooseDate; used: number } | null {
  const a = toks[from]?.str, b = toks[from + 1]?.str, c = toks[from + 2]?.str;
  if (!a) return null;
  if (b && c && /^(19|20)\d{2}$/.test(c)) { const d = readDate(`${a} ${b} ${c}`); if (d) return { date: d, used: 3 }; }
  if (b) { const d = readDate(`${a} ${b.replace(/,$/, "")}`); if (d && (d.m !== undefined)) return { date: d, used: 2 }; }
  const d = readDate(a);
  if (d && (d.y !== undefined || d.a !== undefined || d.m !== undefined)) return { date: d, used: 1 };
  return null;
}

interface Candidate { line: PdfLine; date: LooseDate | null; description: string; money: { cents: number; kind: ColumnKind | null }[]; textX: number; h: number }

/** The statement's last month, read from dates with a year anywhere in the document ("Dec 12, 2025 to Jan 11, 2026"). */
function statementEnd(lines: PdfLine[]): { y: number; m: number } | null {
  let best: { y: number; m: number } | null = null;
  const consider = (y: number, m: number) => { if (y >= 2000 && y <= 2100 && m >= 1 && m <= 12 && (!best || y * 12 + m > best.y * 12 + best.m)) best = { y, m }; };
  for (const line of lines) {
    const text = line.items.map((i) => i.str).join(" ");
    for (const m of text.matchAll(/([A-Za-zéû]{3,9})\.? (\d{1,2}),? (20\d{2})/g)) { const mo = monthNumber(m[1]); if (mo) consider(+m[3], mo); }
    for (const m of text.matchAll(/(\d{1,2}) ([A-Za-zéû]{3,9})\.?,? (20\d{2})/g)) { const mo = monthNumber(m[2]); if (mo) consider(+m[3], mo); }
    for (const m of text.matchAll(/(20\d{2})[-/](\d{2})[-/](\d{2})/g)) consider(+m[1], +m[2]);
    for (const m of text.matchAll(/\b(\d{1,2})\/(\d{1,2})\/(20\d{2})\b/g)) consider(+m[3], Math.min(+m[1], 12));
  }
  return best;
}

/**
 * Reads the lines of a statement PDF into transactions. Money out is negative, money in is positive.
 * `today` anchors the year when the statement never prints one.
 */
export function readPdfStatement(lines: PdfLine[], opts: { today: ISODate; flip?: boolean }): StatementResult {
  const notes: string[] = [];
  const skipped: StatementResult["skipped"] = [];
  const end = statementEnd(lines) ?? { y: +opts.today.slice(0, 4), m: +opts.today.slice(5, 7) };
  const yearFor = (m: number | undefined) => (m !== undefined && m > end.m ? end.y - 1 : end.y);

  let cols: Column[] = [];
  let sawHeadings = false;
  const found: Candidate[] = [];
  const openingBalances = new Map<Candidate | "start", number>();
  let last: Candidate | null = null;

  for (const line of lines) {
    const toks = tokens(line);
    if (!toks.length) continue;
    const head = headings(toks);
    if (head) { cols = head; sawHeadings = true; last = null; continue; }

    let i = 0;
    const first = leadingDate(toks, 0);
    if (first) {
      i = first.used;
      const second = leadingDate(toks, i); // a posting date after the transaction date
      if (second) i += second.used;
    }
    // numbers at the end of the line, right to left
    let j = toks.length;
    const money: Candidate["money"] = [];
    while (j > i && money.length < 3) {
      let str = toks[j - 1].str, width = 1;
      if (/^(CR|DR|-)$/i.test(str) && j - 2 >= i && MONEY.test(toks[j - 2].str)) { str = toks[j - 2].str + str; width = 2; }
      if (!MONEY.test(str)) break;
      const raw = parseMoney(str);
      if (raw === null) break;
      const t = toks[j - width];
      money.unshift({ cents: raw, kind: cols.length ? columnOf({ ...t, right: toks[j - 1].right }, cols) : null });
      j -= width;
    }
    const words = toks.slice(i, j);
    const description = words.map((t) => t.str).join(" ").replace(/\s+/g, " ").trim();
    const text = toks.map((t) => t.str).join(" ");

    if (first ? SUMMARY_ROW.test(description) : NOT_A_TRANSACTION.test(description || text)) {
      // "Opening balance 1,204.11" seeds the running balance for the rows after it
      if (money.length && /balance|solde/i.test(text)) openingBalances.set(last ?? "start", money[money.length - 1].cents);
      if (!first) last = null;
      continue;
    }
    if (first && money.length && description) {
      last = { line, date: first.date, description, money, textX: words[0]?.x ?? 0, h: toks[0].h };
      found.push(last);
    } else if (!first && money.length && description && last && cols.length && money.every((m) => m.kind !== null) && line.page === last.line.page) {
      // same day as the row above: banks print the date once
      last = { line, date: last.date, description, money, textX: words[0]?.x ?? 0, h: toks[0].h };
      found.push(last);
    } else if (!first && !money.length && description && last && line.page === last.line.page
      && line.y - last.line.y > 0 && line.y - last.line.y <= last.h * 1.9 && Math.abs((words[0]?.x ?? 0) - last.textX) < 6 && last.description.length + description.length < 90) {
      // a description that wrapped onto a second line
      last.description += ` ${description}`;
      last.line = { ...last.line, y: line.y };
    } else if (first && description && !money.length) {
      skipped.push({ line: line.page, text, reason: "no amount on the line" });
      last = null;
    } else if (!first) last = null;
  }

  const order = guessOrder(found.map((c) => c.date).filter((d): d is LooseDate => d !== null));
  const out: ParsedTransaction[] = [];
  let balance: number | null = openingBalances.get("start") ?? null;
  let usedBalance = 0, usedColumns = 0, guessed = 0;

  for (const c of found) {
    const date = c.date && resolveDate(c.date, order, yearFor(c.date.m ?? (order === "mdy" ? c.date.a : c.date.b)));
    const text = `${c.description} ${c.money.map((m) => m.cents / 100).join(" ")}`;
    if (!date) { skipped.push({ line: c.line.page, text, reason: "date not understood" }); continue; }

    const balanceCell = c.money.find((m) => m.kind === "balance") ?? (!cols.length && c.money.length >= 2 ? c.money[c.money.length - 1] : undefined);
    const cell = c.money.find((m) => m !== balanceCell);
    let cents: number | null = null;
    if (cell) {
      const size = Math.abs(cell.cents);
      if (cell.kind === "out") { cents = -size; usedColumns++; }
      else if (cell.kind === "in") { cents = size; usedColumns++; }
      else if (balanceCell && balance !== null && Math.abs(Math.abs(balanceCell.cents - balance) - size) <= 1) {
        cents = balanceCell.cents > balance ? size : -size; usedBalance++;
      } else {
        // one unlabelled amount: statements list spending as plain numbers and money in as a minus or "CR"
        cents = -cell.cents; guessed++;
      }
    }
    if (balanceCell) balance = balanceCell.cents;
    if (openingBalances.has(c)) balance = openingBalances.get(c)!;
    if (cents === null) { skipped.push({ line: c.line.page, text, reason: "no amount on the line" }); continue; }
    if (cents === 0) continue;
    out.push({ date, description: c.description, amountCents: opts.flip ? -cents : cents });
  }

  if (!out.length) notes.push(lines.length ? "No transactions found. If this PDF is a scan (a picture of a statement), it has no text to read: use the bank's CSV download instead." : "This PDF has no text in it. Scanned statements can't be read: use the bank's CSV download instead.");
  else {
    if (sawHeadings && usedColumns) notes.push("Money in and out was told apart by the statement's columns.");
    if (usedBalance) notes.push("Money in and out was told apart by the running balance.");
    if (guessed) notes.push("Amounts were read as spending unless marked with a minus or CR, the way card statements print them.");
    notes.push(`Dates without a year were placed in the statement ending ${end.y}-${String(end.m).padStart(2, "0")}.`);
  }
  return { transactions: out, skipped, notes };
}

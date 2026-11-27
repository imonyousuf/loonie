import { useMutation, useQuery } from "convex/react";
import { useEffect, useMemo, useRef, useState, type DragEvent } from "react";
import { api } from "../../convex/_generated/api";
import type { Doc, Id } from "../../convex/_generated/dataModel";
import { CATEGORIES, categorize, type Category, isCategory, merchantKey, type Rule, titleCase } from "../../convex/lib/categories";
import { readCsvStatement, type StatementResult } from "../../convex/lib/csvStatement";
import { addMonths, formatDate, parts } from "../../convex/lib/dates";
import { fingerprints } from "../../convex/lib/fingerprint";
import { formatMoney } from "../../convex/lib/money";
import { type PdfLine, readPdfStatement } from "../../convex/lib/pdfStatement";
import { Loading } from "../App";
import { categoryColor } from "../lib/colors";
import { message } from "../lib/errors";
import { pdfLines } from "../lib/pdf";
import { useStable } from "../lib/stable";
import { useToday } from "../lib/today";
import { IconLeft, IconRight, IconSpend, IconUpload } from "../ui/icons";
import { cheer } from "../ui/Pet";
import { Sheet } from "../ui/Sheet";
import { useToast } from "../ui/toast";

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const monthName = (m: string) => `${MONTHS[Number(m.slice(5)) - 1]} ${m.slice(0, 4)}`;
const shift = (m: string, by: number) => addMonths(`${m}-01`, by).slice(0, 7);

export function Spending() {
  const today = useToday();
  const toast = useToast();
  const range = useQuery(api.transactions.range, {});
  const [month, setMonth] = useState<string | null>(null);
  const current = month ?? range?.last ?? today.slice(0, 7);
  const data = useStable(useQuery(api.transactions.month, { month: current }));
  const imports = useQuery(api.transactions.imports, {});
  const rules = useQuery(api.transactions.rules, {});
  const setCategory = useMutation(api.transactions.setCategory);
  const removeImport = useMutation(api.transactions.removeImport);
  const removeRule = useMutation(api.transactions.removeRule);
  const [importing, setImporting] = useState(false);
  const [showAll, setShowAll] = useState(false);
  useEffect(() => setShowAll(false), [current]);

  if (range === undefined || data === undefined) return <Loading />;

  const choose = (t: Doc<"transactions">, category: string) => toast.attempt(async () => {
    await setCategory({ id: t._id, category });
    const merchant = merchantKey(t.description);
    toast.say(`Moved to ${category}.`, merchant ? { label: `Always for ${titleCase(merchant)}`, run: () => void toast.attempt(() => setCategory({ id: t._id, category, rule: merchant }), (r) => (r.changed ? `Rule saved. ${r.changed} more moved.` : "Rule saved.")) } : undefined);
  });
  const dropImport = async (id: Id<"imports">) => { await toast.attempt(async () => { while (await removeImport({ id })) { /* keep going until it's all gone */ } }, "Statement removed."); };

  const top = data.categories[0]?.cents ?? 1;
  const list = showAll ? data.transactions : data.transactions.slice(0, 40);

  return (
    <div className="page">
      <div className="page-head">
        <div><h1><span className="page-mark"><IconSpend /></span>Spending</h1><p>Import a statement from your bank and see where the month went. Files are read in your browser; only the transactions are saved.</p></div>
        <button className="btn" onClick={() => setImporting(true)}><IconUpload width={18} height={18} />Import a statement</button>
      </div>

      {!range ? (
        <div className="empty"><h3>No transactions yet</h3><p>Download a statement from your bank as a CSV or PDF and bring it in. Loonie sorts it into categories and spots your subscriptions.</p><button className="btn" onClick={() => setImporting(true)}>Import a statement</button></div>
      ) : (<>
        <div className="section-head">
          <div className="month-nav">
            <button className="icon-btn" aria-label="Previous month" disabled={current <= range.first} onClick={() => setMonth(shift(current, -1))}><IconLeft width={20} height={20} /></button>
            <b>{monthName(current)}</b>
            <button className="icon-btn" aria-label="Next month" disabled={current >= range.last} onClick={() => setMonth(shift(current, 1))}><IconRight width={20} height={20} /></button>
          </div>
        </div>
        <div className="stats">
          <div className="stat"><span className="muted small">Money in</span><b className="good">{formatMoney(data.inCents, { trim: true })}</b></div>
          <div className="stat"><span className="muted small">Money out</span><b>{formatMoney(data.outCents, { trim: true })}</b></div>
          <div className="stat"><span className="muted small">Left over</span><b className={data.inCents - data.outCents < 0 ? "late" : ""}>{formatMoney(data.inCents - data.outCents, { trim: true })}</b></div>
        </div>

        <div className="cols">
          <section className="section">
            <div className="section-head"><h2>Transactions</h2><span className="muted">{data.transactions.length} this month</span></div>
            {data.transactions.length === 0 ? <p className="muted">Nothing in {monthName(current)}.</p> : (
              <ul className="tx">
                {list.map((t) => (
                  <li key={t._id}>
                    <span className="d">{formatDate(t.date, undefined, false)}</span>
                    <span className="desc" title={t.description}>{t.description}</span>
                    <span className="c"><i className="dot" style={{ background: categoryColor(t.category) }} /><select className="select" aria-label={`Category for ${t.description}`} value={t.category} onChange={(e) => choose(t, e.target.value)}>{CATEGORIES.map((c) => <option key={c}>{c}</option>)}</select></span>
                    <span className={`a${t.amountCents > 0 ? " in" : ""}`}>{formatMoney(t.amountCents, { sign: true })}</span>
                  </li>
                ))}
              </ul>
            )}
            {!showAll && data.transactions.length > list.length && <button className="btn quiet" onClick={() => setShowAll(true)}>Show all {data.transactions.length}</button>}
          </section>

          <div style={{ display: "grid", gap: 28 }}>
            <section className="section">
              <h2>Where it went</h2>
              {data.categories.length === 0 ? <p className="muted">No spending this month.</p> : (
                <div className="cats">
                  {data.categories.map((c) => (
                    <div className="cat" key={c.category} style={{ ["--k" as string]: categoryColor(c.category) }}><span><i className="dot" />{c.category}</span><b>{formatMoney(c.cents, { trim: true })}</b><div className="meter"><i style={{ width: `${Math.max(2, (c.cents / top) * 100)}%` }} /></div></div>
                  ))}
                </div>
              )}
              <p className="muted small">Transfers between your own accounts aren't counted as spending.</p>
            </section>

            {rules && rules.length > 0 && (
              <section className="section">
                <h2>Your rules</h2>
                <ul className="rows plain">
                  {rules.map((r) => (
                    <li key={r._id}><span className="what"><b>"{r.match}"</b><small>goes in {r.category}</small></span><button className="link" onClick={() => toast.attempt(() => removeRule({ id: r._id }), "Rule removed.")}>Remove</button></li>
                  ))}
                </ul>
              </section>
            )}

            {imports && imports.length > 0 && (
              <section className="section">
                <h2>Statements</h2>
                <ul className="rows plain">
                  {imports.map((i) => (
                    <li key={i._id}><span className="what"><b>{i.filename}</b><small>{i.added} transactions{i.duplicates ? `, ${i.duplicates} already saved` : ""}</small></span><button className="link danger" onClick={() => dropImport(i._id)}>Remove</button></li>
                  ))}
                </ul>
              </section>
            )}
          </div>
        </div>
      </>)}

      {importing && <Import rules={(rules ?? []).filter((r) => isCategory(r.category)) as unknown as Rule[]} today={today} onClose={() => setImporting(false)} onDone={(m) => { setMonth(m); setImporting(false); }} />}
    </div>
  );
}

type Source = { kind: "csv"; text: string } | { kind: "pdf"; lines: PdfLine[] };

/** Reads a statement in the browser, shows what it found, and saves it once you've looked it over. */
function Import({ rules, today, onClose, onDone }: { rules: Rule[]; today: string; onClose: () => void; onDone: (month: string) => void }) {
  const toast = useToast();
  const importBatch = useMutation(api.transactions.importBatch);
  const removeImport = useMutation(api.transactions.removeImport);
  const input = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<{ name: string; source: Source } | null>(null);
  const [flip, setFlip] = useState(false);
  const [picked, setPicked] = useState<Record<number, Category>>({});
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<"reading" | "saving" | null>(null);
  const [over, setOver] = useState(false);

  const result: StatementResult | null = useMemo(() => {
    if (!file) return null;
    return file.source.kind === "csv" ? readCsvStatement(file.source.text, { fallbackYear: parts(today).y, flip }) : readPdfStatement(file.source.lines, { today, flip });
  }, [file, flip, today]);
  const categories = useMemo(() => (result?.transactions ?? []).map((t, i) => picked[i] ?? categorize(t.description, t.amountCents, rules).category), [result, picked, rules]);

  const read = async (f: File | undefined) => {
    if (!f) return;
    setError(null); setPicked({}); setFlip(false);
    const isPdf = /\.pdf$/i.test(f.name) || f.type === "application/pdf";
    const isCsv = /\.(csv|txt|tsv)$/i.test(f.name) || /csv|text\/plain/.test(f.type);
    if (!isPdf && !isCsv) return setError("Choose a CSV or PDF statement from your bank.");
    if (f.size > 15 * 1024 * 1024) return setError("That file is over 15 MB. Statements are much smaller: check it's the right file.");
    setBusy("reading");
    try {
      setFile({ name: f.name, source: isPdf ? { kind: "pdf", lines: await pdfLines(f) } : { kind: "csv", text: await f.text() } });
    } catch {
      setError(isPdf ? "That PDF couldn't be opened. If it has a password, download it again without one." : "That file couldn't be read.");
    }
    setBusy(null);
  };
  const onDrop = (e: DragEvent) => { e.preventDefault(); setOver(false); void read(e.dataTransfer.files[0]); };

  const save = async () => {
    if (!result || !file) return;
    setBusy("saving");
    try {
      const prints = fingerprints(result.transactions);
      const items = result.transactions.map((t, i) => ({ ...t, description: t.description.slice(0, 140), category: categories[i], fingerprint: prints[i].slice(0, 200) }));
      let importId: Id<"imports"> | undefined;
      let added = 0, duplicates = 0;
      for (let i = 0; i < items.length; i += 400) {
        const r = await importBatch({ importId, filename: file.name.slice(0, 120), kind: file.source.kind, items: items.slice(i, i + 400) });
        importId = r.importId; added = r.added; duplicates = r.duplicates;
      }
      // nothing new came from this file, so don't leave an empty statement in the list
      if (added === 0 && importId) await removeImport({ id: importId });
      toast.say(added === 0 ? "Everything in that statement was already saved." : `${added} transactions saved${duplicates ? `, ${duplicates} skipped as already saved` : ""}.`);
      if (added > 0) cheer();
      const latest = result.transactions.reduce((m, t) => (t.date > m ? t.date : m), "0000-00-00");
      onDone(latest.slice(0, 7));
    } catch (e) {
      setError(message(e));
      setBusy(null);
    }
  };

  const n = result?.transactions.length ?? 0;
  return (
    <Sheet title={result ? file!.name : "Import a statement"} onClose={onClose} wide>
      {!result ? (
        <div className="form">
          <div className={`drop${over ? " over" : ""}`} onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)} onDrop={onDrop}>
            <div>
              <h3>{busy === "reading" ? "Reading your statement" : "Drop your statement here"}</h3>
              <p className="muted small">CSV or PDF, downloaded from your bank's website. The file is read on this device and never uploaded.</p>
              {busy === "reading" ? <div className="spinner" /> : <button className="btn" onClick={() => input.current?.click()}>Choose a file</button>}
              <input ref={input} type="file" accept=".csv,.pdf,.txt,text/csv,application/pdf" hidden onChange={(e) => { void read(e.target.files?.[0]); e.target.value = ""; }} />
            </div>
          </div>
          {error && <p className="form-error" role="alert">{error}</p>}
          <p className="muted small">CSV is the most reliable. In online banking, look for "Download transactions" or "Export" on your account's page.</p>
        </div>
      ) : (
        <div className="form">
          <div className="section-head">
            <b>{n === 0 ? "No transactions found" : `${n} transactions found`}</b>
            <label className="check small"><input type="checkbox" checked={flip} onChange={(e) => { setFlip(e.target.checked); setPicked({}); }} />Purchases are listed as positive</label>
          </div>
          <ul className="notes">{result.notes.map((note) => <li key={note}>{note}</li>)}</ul>
          {n > 0 && (
            <div className="preview" tabIndex={0}>
              <table>
                <thead><tr><th>Date</th><th>Description</th><th>Category</th><th style={{ textAlign: "right" }}>Amount</th></tr></thead>
                <tbody>
                  {result.transactions.slice(0, 300).map((t, i) => (
                    <tr key={i}>
                      <td style={{ whiteSpace: "nowrap" }}>{formatDate(t.date, today, false)}</td>
                      <td className="desc" title={t.description}>{t.description}</td>
                      <td className="c"><span><i className="dot" style={{ background: categoryColor(categories[i]) }} /><select className="select" style={{ minHeight: 30, padding: "0 28px 0 8px", fontSize: "0.8125rem" }} aria-label={`Category for ${t.description}`} value={categories[i]} onChange={(e) => setPicked((p) => ({ ...p, [i]: e.target.value as Category }))}>{CATEGORIES.map((c) => <option key={c}>{c}</option>)}</select></span></td>
                      <td className={`a${t.amountCents > 0 ? " in" : ""}`}>{formatMoney(t.amountCents, { sign: true })}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {n > 300 && <p className="muted small">Showing the first 300. All {n} will be saved.</p>}
          {result.skipped.length > 0 && (
            <details className="small"><summary>{result.skipped.length} {result.skipped.length === 1 ? "line" : "lines"} couldn't be read</summary>
              <ul className="mini">{result.skipped.slice(0, 30).map((s, i) => <li key={i}><span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{s.text}</span><span className="muted">{s.reason}</span></li>)}</ul>
            </details>
          )}
          {error && <p className="form-error" role="alert">{error}</p>}
          <div className="actions end">
            <button className="btn quiet" onClick={() => { setFile(null); setError(null); }} disabled={busy !== null}>Choose another file</button>
            <button className="btn" onClick={save} disabled={n === 0 || busy !== null}>{busy === "saving" ? "Saving" : `Save ${n} transactions`}</button>
          </div>
        </div>
      )}
    </Sheet>
  );
}

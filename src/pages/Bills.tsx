import { useMutation, useQuery } from "convex/react";
import { useState, type FormEvent } from "react";
import { api } from "../../convex/_generated/api";
import type { Doc, Id } from "../../convex/_generated/dataModel";
import { addDays, type Cadence, formatDate, isISODate, nextPayday, PER_MONTH, relativeDay } from "../../convex/lib/dates";
import { formatMoney } from "../../convex/lib/money";
import { Loading } from "../App";
import { message } from "../lib/errors";
import { useToday } from "../lib/today";
import { IconPlus, IconBills } from "../ui/icons";
import { cheer } from "../ui/Pet";
import { MoneyInput } from "../ui/MoneyInput";
import { Sheet } from "../ui/Sheet";
import { useToast } from "../ui/toast";

export const CADENCE_LABEL: Record<Cadence, string> = { once: "One time", weekly: "Every week", biweekly: "Every two weeks", monthly: "Every month", quarterly: "Every three months", yearly: "Every year" };

interface Draft { id?: Id<"bills">; name: string; amountCents: number | null; cadence: Cadence; nextDue: string; kind: "bill" | "subscription"; autopay: boolean }

export function Bills() {
  const today = useToday();
  const toast = useToast();
  const bills = useQuery(api.bills.list, {});
  const payments = useQuery(api.bills.payments, {});
  const me = useQuery(api.profile.me, {});
  const suggestions = useQuery(api.transactions.suggestions, { today });
  const markPaid = useMutation(api.bills.markPaid);
  const undoPaid = useMutation(api.bills.undoPaid);
  const dismiss = useMutation(api.transactions.dismissSuggestion);
  const [draft, setDraft] = useState<Draft | null>(null);

  if (bills === undefined || !me?.profile) return <Loading />;
  const profile = me.profile;
  const cutoff = nextPayday(profile.payday, profile.payFrequency, profile.payAnchorDay);
  const overdue = bills.filter((b) => b.nextDue < today);
  const start = profile.payday > today ? profile.payday : today;
  const before = bills.filter((b) => b.nextDue >= today && b.nextDue < start);
  const soon = bills.filter((b) => b.nextDue >= start && b.nextDue < cutoff);
  const later = bills.filter((b) => b.nextDue >= cutoff);
  const monthly = Math.round(bills.reduce((s, b) => s + b.amountCents * PER_MONTH[b.cadence], 0));
  const subs = bills.filter((b) => b.kind === "subscription");

  const pay = (b: Doc<"bills">) => toast.attempt(async () => {
    const r = await markPaid({ id: b._id, paidOn: today });
    cheer();
    toast.say(r.nextDue ? `${b.name} paid. Next due ${formatDate(r.nextDue, today)}.` : `${b.name} paid.`, { label: "Undo", run: () => void toast.attempt(() => undoPaid({ paymentId: r.paymentId })) });
  });
  const blank = (): Draft => ({ name: "", amountCents: null, cadence: "monthly", nextDue: addDays(today, 7), kind: "bill", autopay: false });

  const group = (title: string, list: Doc<"bills">[], hint?: string) => list.length > 0 && (
    <section className="section">
      <div className="section-head"><h2>{title}</h2>{hint && <span className="muted">{hint}</span>}</div>
      <ul className="rows">
        {list.map((b) => {
          const late = b.nextDue < today;
          return (
            <li key={b._id}>
              <span className={`when${late ? " late" : ""}`}><b>{Number(b.nextDue.slice(8))}</b><span>{formatDate(b.nextDue, undefined, false).split(" ")[0]}</span></span>
              <span className="what">
                <b>{b.name}</b>
                <small>{late ? <span className="late">Overdue, was due {formatDate(b.nextDue, today)}</span> : `Due ${relativeDay(b.nextDue, today)}`}<span>{CADENCE_LABEL[b.cadence].toLowerCase()}</span>{b.kind === "subscription" && <span className="tag blue">Subscription</span>}{b.autopay && <span className="tag">Autopay</span>}</small>
              </span>
              <span className="amt">{formatMoney(b.amountCents)}</span>
              <span className="tools">
                <button className="btn sm" onClick={() => pay(b)}>Mark paid</button>
                <button className="btn quiet sm" onClick={() => setDraft({ id: b._id, name: b.name, amountCents: b.amountCents, cadence: b.cadence, nextDue: b.nextDue, kind: b.kind, autopay: b.autopay })}>Edit</button>
              </span>
            </li>
          );
        })}
      </ul>
    </section>
  );

  return (
    <div className="page">
      <div className="page-head">
        <div><h1><span className="page-mark k-bills"><IconBills /></span>Bills and subscriptions</h1><p>Everything that comes due, by date. Each paycheque covers what's due before the next one.</p></div>
        <button className="btn" onClick={() => setDraft(blank())}><IconPlus width={18} height={18} />Add a bill</button>
      </div>

      {bills.length > 0 && (
        <div className="stats">
          <div className="stat tinted k-bills"><span className="muted small">A typical month</span><b>{formatMoney(monthly, { trim: true })}</b></div>
          <div className="stat"><span className="muted small">Subscriptions</span><b>{subs.length}</b><span className="muted small">{formatMoney(Math.round(subs.reduce((s, b) => s + b.amountCents * PER_MONTH[b.cadence], 0)), { trim: true })} a month</span></div>
          <div className="stat"><span className="muted small">Due before {formatDate(cutoff, today, false)}</span><b>{formatMoney([...overdue, ...before, ...soon].reduce((s, b) => s + b.amountCents, 0), { trim: true })}</b></div>
        </div>
      )}

      {suggestions && suggestions.length > 0 && (
        <section className="section">
          <div className="section-head"><h2>Found in your statements</h2><span className="muted">Charges that repeat and aren't on your list</span></div>
          <ul className="rows plain">
            {suggestions.map((g) => (
              <li key={g.key}>
                <span className="what"><b>{g.name}</b><small>{CADENCE_LABEL[g.cadence].toLowerCase()}, charged {g.count} times, last on {formatDate(g.lastDate, today, false)}</small></span>
                <span className="amt">{formatMoney(g.amountCents)}</span>
                <span className="tools">
                  <button className="btn sm" onClick={() => setDraft({ name: g.name, amountCents: g.amountCents, cadence: g.cadence, nextDue: g.nextDue < today ? today : g.nextDue, kind: "subscription", autopay: true })}>Add to bills</button>
                  <button className="btn quiet sm" onClick={() => toast.attempt(() => dismiss({ name: g.name }))}>Not a bill</button>
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {bills.length === 0 ? (
        <div className="empty"><h3>No bills yet</h3><p>Add rent, your phone, subscriptions: anything with a due date. Loonie will set money aside for each one from the right paycheque.</p><button className="btn" onClick={() => setDraft(blank())}>Add your first bill</button></div>
      ) : (<>
        {group("Overdue", overdue)}
        {group("Due before payday", before, "covered by your last paycheque")}
        {group(profile.payday > today ? "Your next paycheque covers" : "This paycheque covers", soon, `due before ${formatDate(cutoff, today, false)}`)}
        {group("Later", later)}
      </>)}

      {payments && payments.length > 0 && (
        <section className="section">
          <h2>Recently paid</h2>
          <ul className="rows plain">
            {payments.slice(0, 6).map((p) => (
              <li key={p._id}>
                <span className="what"><b>{p.name}</b><small>Paid {formatDate(p.paidOn, today)}, was due {formatDate(p.dueDate, today, false)}</small></span>
                <span className="amt">{formatMoney(p.amountCents)}<button className="link" onClick={() => toast.attempt(() => undoPaid({ paymentId: p._id }), "Payment undone.")}>Undo</button></span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {draft && <BillForm draft={draft} onClose={() => setDraft(null)} />}
    </div>
  );
}

function BillForm({ draft, onClose }: { draft: Draft; onClose: () => void }) {
  const toast = useToast();
  const add = useMutation(api.bills.add);
  const update = useMutation(api.bills.update);
  const remove = useMutation(api.bills.remove);
  const [d, setD] = useState(draft);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const set = (patch: Partial<Draft>) => setD((x) => ({ ...x, ...patch }));

  const save = async (e: FormEvent) => {
    e.preventDefault();
    if (!d.name.trim()) return setError("Give the bill a name.");
    if (!d.amountCents) return setError("Add the amount.");
    if (!isISODate(d.nextDue)) return setError("Pick the date it's next due.");
    setBusy(true);
    const fields = { name: d.name, amountCents: d.amountCents, cadence: d.cadence, nextDue: d.nextDue, kind: d.kind, autopay: d.autopay };
    try {
      if (d.id) await update({ id: d.id, ...fields }); else await add(fields);
      toast.say(d.id ? "Bill saved." : `${d.name.trim()} added.`);
      onClose();
    } catch (err) { setError(message(err)); setBusy(false); }
  };

  return (
    <Sheet title={d.id ? "Edit bill" : "Add a bill"} onClose={onClose}>
      <form className="form" onSubmit={save}>
        <label className="field"><span>Name</span><input className="input" value={d.name} onChange={(e) => set({ name: e.target.value })} maxLength={60} autoFocus={!d.id} placeholder="Rent, phone, Netflix" /></label>
        <div className="row2">
          <div className="field"><label htmlFor="bill-amount">Amount</label><MoneyInput id="bill-amount" value={d.amountCents} onChange={(c) => set({ amountCents: c })} /></div>
          <label className="field"><span>Next due</span><input className="input" type="date" value={d.nextDue} onChange={(e) => set({ nextDue: e.target.value })} /></label>
        </div>
        <div className="row2">
          <label className="field"><span>Repeats</span>
            <select className="select" value={d.cadence} onChange={(e) => set({ cadence: e.target.value as Cadence })}>{(Object.keys(CADENCE_LABEL) as Cadence[]).map((c) => <option key={c} value={c}>{CADENCE_LABEL[c]}</option>)}</select>
          </label>
          <label className="field"><span>Kind</span>
            <select className="select" value={d.kind} onChange={(e) => set({ kind: e.target.value as Draft["kind"] })}><option value="bill">Bill</option><option value="subscription">Subscription</option></select>
          </label>
        </div>
        <label className="check"><input type="checkbox" checked={d.autopay} onChange={(e) => set({ autopay: e.target.checked })} />It's paid automatically</label>
        {error && <p className="form-error" role="alert">{error}</p>}
        <div className="actions">
          {d.id && <button type="button" className="btn danger" disabled={busy} onClick={async () => { if (await toast.attempt(() => remove({ id: d.id! }), "Bill deleted.")) onClose(); }}>Delete</button>}
          <button className="btn" disabled={busy} style={{ marginLeft: "auto" }}>{busy ? "Saving" : d.id ? "Save bill" : "Add bill"}</button>
        </div>
      </form>
    </Sheet>
  );
}

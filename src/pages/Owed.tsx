import { useMutation, useQuery } from "convex/react";
import { useState, type FormEvent } from "react";
import { api } from "../../convex/_generated/api";
import type { Id } from "../../convex/_generated/dataModel";
import { formatDate, isISODate } from "../../convex/lib/dates";
import { formatMoney } from "../../convex/lib/money";
import { Loading } from "../App";
import { message } from "../lib/errors";
import { useToday } from "../lib/today";
import { IconPlus, IconOwed } from "../ui/icons";
import { cheer } from "../ui/Pet";
import { MoneyInput } from "../ui/MoneyInput";
import { Sheet } from "../ui/Sheet";
import { useToast } from "../ui/toast";

interface Draft { id?: Id<"debts">; person: string; note: string; amountCents: number | null; perPayCents: number | null }
interface Paying { id: Id<"debts">; person: string; remainingCents: number; suggestCents: number }

export function Owed() {
  const today = useToday();
  const toast = useToast();
  const debts = useQuery(api.debts.list, {});
  const undo = useMutation(api.debts.undoPayment);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [paying, setPaying] = useState<Paying | null>(null);

  if (debts === undefined) return <Loading />;
  const open = debts.filter((d) => d.remainingCents > 0);
  const total = open.reduce((s, d) => s + d.remainingCents, 0);
  const perPay = open.reduce((s, d) => s + Math.min(d.perPayCents, d.remainingCents), 0);
  const blank = (): Draft => ({ person: "", note: "", amountCents: null, perPayCents: null });

  return (
    <div className="page">
      <div className="page-head">
        <div><h1><span className="page-mark k-owed"><IconOwed /></span>People you owe</h1><p>Pay people back a bit from every paycheque, and always know where you stand with each of them.</p></div>
        <button className="btn" onClick={() => setDraft(blank())}><IconPlus width={18} height={18} />Add a person</button>
      </div>

      {debts.length === 0 ? (
        <div className="empty"><h3>You don't owe anyone</h3><p>If you borrow from a friend or family, add it here with what you can pay back each paycheque.</p><button className="btn" onClick={() => setDraft(blank())}>Add a person</button></div>
      ) : (<>
        <div className="stats">
          <div className="stat tinted k-owed"><span className="muted small">Still owed</span><b>{formatMoney(total, { trim: true })}</b></div>
          <div className="stat"><span className="muted small">Going out each paycheque</span><b>{formatMoney(perPay, { trim: true })}</b></div>
          {perPay > 0 && <div className="stat"><span className="muted small">Clear in about</span><b>{Math.max(...open.map((d) => (d.perPayCents > 0 ? Math.ceil(d.remainingCents / d.perPayCents) : 0)))} paycheques</b></div>}
        </div>
        <div className="people">
          {debts.map((d) => {
            const done = d.remainingCents === 0;
            return (
              <article className="person" key={d._id}>
                <div className="person-top">
                  <h3><span className="avatar k-owed" aria-hidden>{d.person.trim().charAt(0).toUpperCase()}</span>{d.person}{done && <span className="tag green" style={{ marginLeft: 8 }}>Paid back</span>}</h3>
                  <span><b className="num" style={{ fontSize: "1.25rem" }}>{formatMoney(d.remainingCents)}</b> <span className="muted small">left of {formatMoney(d.amountCents, { trim: true })}</span></span>
                </div>
                <div className="meter k-owed" role="img" aria-label={`${Math.round((d.paidCents / d.amountCents) * 100)}% paid back`}><i style={{ width: `${(d.paidCents / d.amountCents) * 100}%` }} /></div>
                <p className="muted small">{d.note ? `${d.note}. ` : ""}{done ? "All settled." : d.perPayCents > 0 ? `${formatMoney(Math.min(d.perPayCents, d.remainingCents), { trim: true })} from each paycheque, ${Math.ceil(d.remainingCents / d.perPayCents)} to go.` : "No amount set per paycheque."}</p>
                <div className="actions">
                  {!done && <button className="btn sm" onClick={() => setPaying({ id: d._id, person: d.person, remainingCents: d.remainingCents, suggestCents: Math.min(d.perPayCents || d.remainingCents, d.remainingCents) })}>Record a payment</button>}
                  <button className="btn quiet sm" onClick={() => setDraft({ id: d._id, person: d.person, note: d.note, amountCents: d.amountCents, perPayCents: d.perPayCents })}>Edit</button>
                </div>
                {d.payments.length > 0 && (
                  <details>
                    <summary>{d.payments.length === 1 ? "1 payment" : `${d.payments.length} payments`}</summary>
                    <ul className="mini">
                      {d.payments.map((p) => (
                        <li key={p._id}><span>{formatDate(p.paidOn, today)}</span><span><b>{formatMoney(p.amountCents)}</b> <button className="link" onClick={() => toast.attempt(() => undo({ paymentId: p._id }), "Payment removed.")}>Undo</button></span></li>
                      ))}
                    </ul>
                  </details>
                )}
              </article>
            );
          })}
        </div>
      </>)}

      {draft && <DebtForm draft={draft} today={today} onClose={() => setDraft(null)} />}
      {paying && <PayForm paying={paying} today={today} onClose={() => setPaying(null)} />}
    </div>
  );
}

function DebtForm({ draft, today, onClose }: { draft: Draft; today: string; onClose: () => void }) {
  const toast = useToast();
  const add = useMutation(api.debts.add);
  const update = useMutation(api.debts.update);
  const remove = useMutation(api.debts.remove);
  const [d, setD] = useState(draft);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const save = async (e: FormEvent) => {
    e.preventDefault();
    if (!d.person.trim()) return setError("Add the person's name.");
    if (!d.amountCents) return setError("Add how much you owe in total.");
    setBusy(true);
    const fields = { person: d.person, note: d.note, amountCents: d.amountCents, perPayCents: d.perPayCents ?? 0 };
    try {
      if (d.id) await update({ id: d.id, ...fields }); else await add({ ...fields, createdOn: today });
      toast.say(d.id ? "Saved." : `${d.person.trim()} added.`);
      onClose();
    } catch (err) { setError(message(err)); setBusy(false); }
  };

  return (
    <Sheet title={d.id ? "Edit" : "Add a person you owe"} onClose={onClose}>
      <form className="form" onSubmit={save}>
        <label className="field"><span>Who</span><input className="input" value={d.person} onChange={(e) => setD({ ...d, person: e.target.value })} maxLength={40} autoFocus={!d.id} /></label>
        <div className="row2">
          <div className="field"><label htmlFor="debt-total">Total you borrowed</label><MoneyInput id="debt-total" value={d.amountCents} onChange={(c) => setD({ ...d, amountCents: c })} /></div>
          <div className="field"><label htmlFor="debt-per">Pay back each paycheque</label><MoneyInput id="debt-per" value={d.perPayCents} onChange={(c) => setD({ ...d, perPayCents: c })} /></div>
        </div>
        <label className="field"><span>What it was for</span><input className="input" value={d.note} onChange={(e) => setD({ ...d, note: e.target.value })} maxLength={80} placeholder="Optional" /></label>
        {error && <p className="form-error" role="alert">{error}</p>}
        <div className="actions">
          {d.id && <button type="button" className="btn danger" disabled={busy} onClick={async () => { if (await toast.attempt(() => remove({ id: d.id! }), "Removed.")) onClose(); }}>Delete</button>}
          <button className="btn" disabled={busy} style={{ marginLeft: "auto" }}>{busy ? "Saving" : d.id ? "Save" : "Add person"}</button>
        </div>
      </form>
    </Sheet>
  );
}

function PayForm({ paying, today, onClose }: { paying: Paying; today: string; onClose: () => void }) {
  const toast = useToast();
  const pay = useMutation(api.debts.pay);
  const [cents, setCents] = useState<number | null>(paying.suggestCents);
  const [date, setDate] = useState(today);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const save = async (e: FormEvent) => {
    e.preventDefault();
    if (!cents) return setError("Add how much you paid.");
    if (cents > paying.remainingCents) return setError(`That's more than the ${formatMoney(paying.remainingCents)} you still owe.`);
    if (!isISODate(date)) return setError("Pick the date you paid.");
    setBusy(true);
    try {
      await pay({ id: paying.id, amountCents: cents, paidOn: date });
      cheer();
      toast.say(cents === paying.remainingCents ? `You've paid ${paying.person} back in full.` : `Payment to ${paying.person} recorded.`);
      onClose();
    } catch (err) { setError(message(err)); setBusy(false); }
  };

  return (
    <Sheet title={`Payment to ${paying.person}`} onClose={onClose}>
      <form className="form" onSubmit={save}>
        <div className="row2">
          <div className="field"><label htmlFor="pay-amount">Amount</label><MoneyInput id="pay-amount" value={cents} onChange={setCents} autoFocus /><small>{formatMoney(paying.remainingCents)} still owed</small></div>
          <label className="field"><span>Paid on</span><input className="input" type="date" value={date} onChange={(e) => setDate(e.target.value)} /></label>
        </div>
        {error && <p className="form-error" role="alert">{error}</p>}
        <div className="actions end"><button type="button" className="btn quiet" onClick={() => setCents(paying.remainingCents)}>Pay it all off</button><button className="btn" disabled={busy}>{busy ? "Saving" : "Record payment"}</button></div>
      </form>
    </Sheet>
  );
}

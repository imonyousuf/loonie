import { useMutation, useQuery } from "convex/react";
import { useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { api } from "../../convex/_generated/api";
import { formatDate, isISODate } from "../../convex/lib/dates";
import { formatMoney } from "../../convex/lib/money";
import { Loading } from "../App";
import { message } from "../lib/errors";
import { useToday } from "../lib/today";
import { MoneyInput } from "../ui/MoneyInput";
import { Sheet } from "../ui/Sheet";
import { IconFund } from "../ui/icons";
import { cheer } from "../ui/Pet";
import { useToast } from "../ui/toast";

export function Fund() {
  const today = useToday();
  const toast = useToast();
  const fund = useQuery(api.fund.get, {});
  const me = useQuery(api.profile.me, {});
  const remove = useMutation(api.fund.remove);
  const [moving, setMoving] = useState<"in" | "out" | null>(null);

  if (fund === undefined || !me?.profile) return <Loading />;
  const { emergencyTargetCents: target, emergencyPerPayCents: perPay } = me.profile;
  const balance = Math.max(0, fund.balanceCents);
  const left = Math.max(0, target - balance);
  const share = target > 0 ? Math.min(1, balance / target) : 0;

  return (
    <div className="page">
      <div className="page-head">
        <div><h1><span className="page-mark k-emergency"><IconFund /></span>Emergency fund</h1><p>Money for the flat tire or the short week, so one bad day doesn't turn into owing someone.</p></div>
        <div className="actions">
          <button className="btn" onClick={() => setMoving("in")}>Add money</button>
          <button className="btn quiet" onClick={() => setMoving("out")} disabled={balance === 0}>Take money out</button>
        </div>
      </div>

      <div className="card tinted k-emergency" style={{ gap: 16 }}>
        <div className="pair" style={{ alignItems: "flex-end" }}>
          <div><span className="muted small">Saved so far</span><div className="big">{formatMoney(balance, { trim: true })}</div></div>
          <span className="muted">{target > 0 ? `Goal ${formatMoney(target, { trim: true })}` : "No goal set"}</span>
        </div>
        {target > 0 && <div className="meter k-emergency" style={{ height: 14 }} role="img" aria-label={`${Math.round(share * 100)}% of your goal`}><i style={{ width: `${share * 100}%` }} /></div>}
        <p className="muted">
          {target === 0 ? "Set a goal to start building it up." : left === 0 ? "You've reached your goal. Paycheques stop adding to it until you dip in." : perPay > 0 ? `${formatMoney(left, { trim: true })} to go. At ${formatMoney(perPay, { trim: true })} a paycheque that's about ${Math.ceil(left / perPay)} more paycheques.` : `${formatMoney(left, { trim: true })} to go. Nothing is set to go in each paycheque yet.`}
          {" "}<Link to="/app/settings">Change the goal</Link>
        </p>
      </div>

      <section className="section">
        <h2>In and out</h2>
        {fund.entries.length === 0 ? <p className="muted">Nothing yet. Money you set aside on payday shows up here.</p> : (
          <ul className="rows plain">
            {fund.entries.map((e) => (
              <li key={e._id}>
                <span className="what"><b>{e.note || (e.amountCents > 0 ? "Added" : "Taken out")}</b><small>{formatDate(e.date, today)}</small></span>
                <span className="amt"><span className={e.amountCents > 0 ? "good" : "late"}>{formatMoney(e.amountCents, { sign: true })}</span><button className="link" onClick={() => toast.attempt(() => remove({ id: e._id }), "Entry removed.")}>Remove</button></span>
              </li>
            ))}
          </ul>
        )}
      </section>

      {moving && <MoveForm direction={moving} balance={balance} today={today} onClose={() => setMoving(null)} />}
    </div>
  );
}

function MoveForm({ direction, balance, today, onClose }: { direction: "in" | "out"; balance: number; today: string; onClose: () => void }) {
  const toast = useToast();
  const add = useMutation(api.fund.add);
  const [cents, setCents] = useState<number | null>(null);
  const [date, setDate] = useState(today);
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const out = direction === "out";

  const save = async (e: FormEvent) => {
    e.preventDefault();
    if (!cents) return setError("Add an amount.");
    if (out && cents > balance) return setError(`There's only ${formatMoney(balance)} in the fund.`);
    if (!isISODate(date)) return setError("Pick a date.");
    setBusy(true);
    try {
      await add({ amountCents: out ? -cents : cents, date, note });
      toast.say(out ? "Taken out of the fund." : "Added to the fund.");
      if (!out) cheer();
      onClose();
    } catch (err) { setError(message(err)); setBusy(false); }
  };

  return (
    <Sheet title={out ? "Take money out" : "Add money"} onClose={onClose}>
      <form className="form" onSubmit={save}>
        <div className="row2">
          <div className="field"><label htmlFor="fund-amount">Amount</label><MoneyInput id="fund-amount" value={cents} onChange={setCents} autoFocus />{out && <small>{formatMoney(balance)} available</small>}</div>
          <label className="field"><span>Date</span><input className="input" type="date" value={date} onChange={(e) => setDate(e.target.value)} /></label>
        </div>
        <label className="field"><span>{out ? "What it was for" : "Note"}</span><input className="input" value={note} onChange={(e) => setNote(e.target.value)} maxLength={80} placeholder={out ? "Flat tire, vet, short week" : "Optional"} /></label>
        {error && <p className="form-error" role="alert">{error}</p>}
        <div className="actions end"><button className="btn" disabled={busy}>{busy ? "Saving" : out ? "Take it out" : "Add it"}</button></div>
      </form>
    </Sheet>
  );
}

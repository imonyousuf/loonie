import { useConvexAuth, useMutation, useQuery } from "convex/react";
import { useState, type FormEvent } from "react";
import { Navigate, useNavigate } from "react-router-dom";
import { api } from "../../convex/_generated/api";
import { addDays, isISODate, type PayFrequency } from "../../convex/lib/dates";
import { formatMoney } from "../../convex/lib/money";
import { Loading } from "../App";
import { message } from "../lib/errors";
import { useToday } from "../lib/today";
import { Logo } from "../ui/icons";
import { MoneyInput } from "../ui/MoneyInput";

export const FREQUENCIES: { id: PayFrequency; label: string }[] = [
  { id: "weekly", label: "Every week" },
  { id: "biweekly", label: "Every two weeks" },
  { id: "semimonthly", label: "Twice a month" },
  { id: "monthly", label: "Once a month" },
];

/** Three short steps: how you're paid, what to set aside, and your first bills. */
export function Welcome() {
  const { isLoading, isAuthenticated } = useConvexAuth();
  const me = useQuery(api.profile.me, isAuthenticated ? {} : "skip");
  const setUp = useMutation(api.profile.setUp);
  const addBill = useMutation(api.bills.add);
  const navigate = useNavigate();
  const today = useToday();

  const [step, setStep] = useState(0);
  const [name, setName] = useState("");
  const [pay, setPay] = useState<number | null>(null);
  const [frequency, setFrequency] = useState<PayFrequency>("biweekly");
  const [payday, setPayday] = useState("");
  const [essentials, setEssentials] = useState<number | null>(null);
  const [target, setTarget] = useState<number | null>(100000);
  const [perPay, setPerPay] = useState<number | null>(5000);
  const [bills, setBills] = useState([{ name: "Rent", cents: null as number | null, due: "" }, { name: "Phone", cents: null as number | null, due: "" }, { name: "", cents: null as number | null, due: "" }]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (isLoading || (isAuthenticated && me === undefined)) return <Loading />;
  if (!isAuthenticated || !me) return <Navigate to="/signin" replace />;
  if (me.profile && !busy) return <Navigate to="/app" replace />;

  const next = (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (step === 0) {
      if (!name.trim()) return setError("Add your first name.");
      if (!pay) return setError("Add what a usual paycheque comes to, after tax.");
      if (!isISODate(payday)) return setError("Pick your next payday.");
      if (payday < addDays(today, -31)) return setError("That payday is more than a month ago. Pick your next one.");
    }
    if (step === 1 && (essentials === null || target === null || perPay === null)) return setError("Fill in each amount. Zero is fine.");
    if (step < 2) return setStep(step + 1);
    void finish();
  };

  const finish = async () => {
    setBusy(true);
    try {
      await setUp({ name, payCents: pay!, payFrequency: frequency, payday, essentialsCents: essentials ?? 0, emergencyTargetCents: target ?? 0, emergencyPerPayCents: perPay ?? 0 });
      for (const b of bills) {
        if (b.name.trim() && b.cents && isISODate(b.due)) await addBill({ name: b.name, amountCents: b.cents, cadence: "monthly", nextDue: b.due, kind: "bill", autopay: false });
      }
      navigate("/app", { replace: true });
    } catch (e) {
      setError(message(e));
      setBusy(false);
    }
  };
  const setBill = (i: number, patch: Partial<(typeof bills)[number]>) => setBills((list) => list.map((b, j) => (j === i ? { ...b, ...patch } : b)));

  return (
    <div className="welcome">
      <form className="welcome-box" onSubmit={next}>
        <span className="brand" style={{ padding: 0 }}><Logo />Loonie</span>
        <div className="steps" role="img" aria-label={`Step ${step + 1} of 3`}>{[0, 1, 2].map((i) => <i key={i} className={i <= step ? "on" : ""} />)}</div>

        {step === 0 && (<>
          <div><h1>How are you paid?</h1><p className="muted" style={{ marginTop: 8 }}>Loonie plans one paycheque at a time, so it starts with yours.</p></div>
          <label className="field"><span>Your first name</span><input className="input" autoComplete="given-name" autoFocus value={name} onChange={(e) => setName(e.target.value)} maxLength={40} /></label>
          <div className="row2">
            <div className="field"><label htmlFor="pay">A usual paycheque</label><MoneyInput id="pay" value={pay} onChange={setPay} /><small>What lands in your account, after tax.</small></div>
            <label className="field"><span>How often</span>
              <select className="select" value={frequency} onChange={(e) => setFrequency(e.target.value as PayFrequency)}>{FREQUENCIES.map((f) => <option key={f.id} value={f.id}>{f.label}</option>)}</select>
            </label>
          </div>
          <label className="field"><span>Your next payday</span><input className="input" type="date" value={payday} onChange={(e) => setPayday(e.target.value)} /></label>
        </>)}

        {step === 1 && (<>
          <div><h1>What do you set aside?</h1><p className="muted" style={{ marginTop: 8 }}>After bills, each paycheque covers these before anything is free to spend. You can change them any time.</p></div>
          <div className="field"><label htmlFor="ess">Essentials each paycheque</label><MoneyInput id="ess" value={essentials} onChange={setEssentials} autoFocus /><small>Groceries, gas, transit: what it takes to reach the next payday.</small></div>
          <div className="row2">
            <div className="field"><label htmlFor="goal">Emergency fund goal</label><MoneyInput id="goal" value={target} onChange={setTarget} /></div>
            <div className="field"><label htmlFor="per">Add each paycheque</label><MoneyInput id="per" value={perPay} onChange={setPerPay} /></div>
          </div>
          {pay && perPay ? <p className="muted small">At {formatMoney(perPay, { trim: true })} a paycheque you'd reach {formatMoney(target ?? 0, { trim: true })} in about {Math.ceil((target ?? 0) / perPay)} paycheques.</p> : null}
        </>)}

        {step === 2 && (<>
          <div><h1>Add your main bills</h1><p className="muted" style={{ marginTop: 8 }}>Just the monthly ones you know by heart. Skip any row, and add the rest later.</p></div>
          <div style={{ display: "grid", gap: 10 }}>
            {bills.map((b, i) => (
              <div className="quick" key={i}>
                <input className="input" placeholder="Bill name" aria-label={`Bill ${i + 1} name`} value={b.name} onChange={(e) => setBill(i, { name: e.target.value })} maxLength={60} />
                <input className="input" type="date" aria-label={`Bill ${i + 1} next due date`} value={b.due} onChange={(e) => setBill(i, { due: e.target.value })} />
                <MoneyInput label={`Bill ${i + 1} amount`} value={b.cents} onChange={(c) => setBill(i, { cents: c })} />
              </div>
            ))}
          </div>
          <p className="muted small">A row is saved when it has a name, a due date and an amount.</p>
        </>)}

        {error && <p className="form-error" role="alert">{error}</p>}
        <div className="actions">
          {step > 0 && <button type="button" className="btn quiet" onClick={() => { setError(null); setStep(step - 1); }} disabled={busy}>Back</button>}
          <button className="btn" disabled={busy} style={{ marginLeft: "auto" }}>{step < 2 ? "Continue" : busy ? "Saving" : "Finish setup"}</button>
        </div>
      </form>
    </div>
  );
}

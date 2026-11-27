import { useAuthActions } from "@convex-dev/auth/react";
import { useMutation, useQuery } from "convex/react";
import { useState, type FormEvent, type ReactNode } from "react";
import { useNavigate } from "react-router-dom";
import { api } from "../../convex/_generated/api";
import { isISODate, type PayFrequency } from "../../convex/lib/dates";
import { Loading } from "../App";
import { message } from "../lib/errors";
import { setPrefs, type ThemeChoice, usePrefs } from "../lib/prefs";
import { IconDevice, IconMoon, IconSun } from "../ui/icons";
import { Pet } from "../ui/Pet";
import { MoneyInput } from "../ui/MoneyInput";
import { Sheet } from "../ui/Sheet";
import { useToast } from "../ui/toast";
import { FREQUENCIES } from "./Welcome";

const THEMES: { id: ThemeChoice; label: string; icon: ReactNode }[] = [
  { id: "system", label: "Auto", icon: <IconDevice /> },
  { id: "light", label: "Light", icon: <IconSun /> },
  { id: "dark", label: "Dark", icon: <IconMoon /> },
];

export function Settings() {
  const me = useQuery(api.profile.me, {});
  if (!me?.profile) return <Loading />;
  return <Form key={me.profile._id} me={me} />;
}

function Form({ me }: { me: NonNullable<ReturnType<typeof useQuery<typeof api.profile.me>>> }) {
  const p = me.profile!;
  const toast = useToast();
  const navigate = useNavigate();
  const { signOut } = useAuthActions();
  const update = useMutation(api.profile.update);
  const removeAccount = useMutation(api.account.remove);
  const [name, setName] = useState(p.name);
  const [pay, setPay] = useState<number | null>(p.payCents);
  const [frequency, setFrequency] = useState<PayFrequency>(p.payFrequency);
  const [payday, setPayday] = useState(p.payday);
  const [essentials, setEssentials] = useState<number | null>(p.essentialsCents);
  const [target, setTarget] = useState<number | null>(p.emergencyTargetCents);
  const [perPay, setPerPay] = useState<number | null>(p.emergencyPerPayCents);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const prefs = usePrefs();
  const [petName, setPetName] = useState(prefs.petName);

  const save = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!name.trim()) return setError("Add your name.");
    if (!pay) return setError("Add your usual paycheque.");
    if (!isISODate(payday)) return setError("Pick your next payday.");
    if (essentials === null || target === null || perPay === null) return setError("Fill in each amount. Zero is fine.");
    setBusy(true);
    try {
      await update({ name, payCents: pay, payFrequency: frequency, payday, essentialsCents: essentials, emergencyTargetCents: target, emergencyPerPayCents: perPay });
      toast.say("Settings saved.");
    } catch (err) { setError(message(err)); }
    setBusy(false);
  };
  const leave = async () => { await signOut(); navigate("/", { replace: true }); };
  const destroy = async () => {
    if (await toast.attempt(() => removeAccount({}))) { await signOut(); navigate("/", { replace: true }); }
  };

  return (
    <div className="page" style={{ maxWidth: 620 }}>
      <div className="page-head"><div><h1>Settings</h1></div></div>
      <form className="form card" onSubmit={save}>
        <h2>Your pay</h2>
        <label className="field"><span>First name</span><input className="input" value={name} onChange={(e) => setName(e.target.value)} maxLength={40} autoComplete="given-name" /></label>
        <div className="row2">
          <div className="field"><label htmlFor="set-pay">A usual paycheque</label><MoneyInput id="set-pay" value={pay} onChange={setPay} /></div>
          <label className="field"><span>How often</span><select className="select" value={frequency} onChange={(e) => setFrequency(e.target.value as PayFrequency)}>{FREQUENCIES.map((f) => <option key={f.id} value={f.id}>{f.label}</option>)}</select></label>
        </div>
        <label className="field"><span>Next payday</span><input className="input" type="date" value={payday} onChange={(e) => setPayday(e.target.value)} /><small>Change this if the date in the app is off.</small></label>
        <h2 style={{ marginTop: 12 }}>What you set aside</h2>
        <div className="field"><label htmlFor="set-ess">Essentials each paycheque</label><MoneyInput id="set-ess" value={essentials} onChange={setEssentials} /><small>Groceries, gas, transit.</small></div>
        <div className="row2">
          <div className="field"><label htmlFor="set-goal">Emergency fund goal</label><MoneyInput id="set-goal" value={target} onChange={setTarget} /></div>
          <div className="field"><label htmlFor="set-per">Add each paycheque</label><MoneyInput id="set-per" value={perPay} onChange={setPerPay} /></div>
        </div>
        {error && <p className="form-error" role="alert">{error}</p>}
        <div className="actions"><button className="btn" disabled={busy}>{busy ? "Saving" : "Save settings"}</button></div>
      </form>

      <section className="section">
        <h2>Look and feel</h2>
        <div className="card">
          <div className="field">
            <span id="theme-label">Theme</span>
            <div className="switch" role="group" aria-labelledby="theme-label">
              {THEMES.map((t) => <button key={t.id} type="button" aria-pressed={prefs.theme === t.id} onClick={() => setPrefs({ theme: t.id })}>{t.icon}{t.label}</button>)}
            </div>
            <small>Auto follows your phone or computer.</small>
          </div>
          <div className="pet-setting">
            <Pet mood={prefs.pet ? "happy" : "sleepy"} size={84} />
            <div className="form" style={{ gap: 12 }}>
              <label className="check"><input type="checkbox" checked={prefs.pet} onChange={(e) => setPrefs({ pet: e.target.checked })} />Keep a pet in the app</label>
              <label className="field"><span>Its name</span><input className="input" value={petName} maxLength={16} disabled={!prefs.pet} onChange={(e) => { setPetName(e.target.value); if (e.target.value.trim()) setPrefs({ petName: e.target.value.trim() }); }} /></label>
              <p className="muted small">A loon chick who watches your envelopes and tells you the one thing worth knowing. Pat it any time.</p>
            </div>
          </div>
          <p className="muted small">These two choices are saved on this device only.</p>
        </div>
      </section>

      <section className="section">
        <h2>Account</h2>
        <p className="muted">{me.guest ? "This is a demo account with sample data. It's deleted a day after it was made." : `Signed in as ${me.email}.`}</p>
        <div className="actions">
          <button className="btn quiet" onClick={leave}>{me.guest ? "Leave the demo" : "Sign out"}</button>
          <button className="btn danger" onClick={() => setDeleting(true)}>{me.guest ? "Delete this demo now" : "Delete my account"}</button>
        </div>
      </section>

      {deleting && (
        <Sheet title="Delete everything?" onClose={() => setDeleting(false)}>
          <div className="form">
            <p>This deletes your account and all of it: bills, people you owe, the emergency fund log, paycheques and every imported transaction. It can't be undone.</p>
            <div className="actions end"><button className="btn quiet" onClick={() => setDeleting(false)}>Keep my account</button><button className="btn danger" onClick={destroy}>Delete everything</button></div>
          </div>
        </Sheet>
      )}
    </div>
  );
}

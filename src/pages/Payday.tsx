import { useMutation, useQuery } from "convex/react";
import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../../convex/_generated/api";
import type { Id } from "../../convex/_generated/dataModel";
import { formatDate, relativeDay } from "../../convex/lib/dates";
import { formatMoney } from "../../convex/lib/money";
import { Loading } from "../App";
import { useStable } from "../lib/stable";
import { useToday } from "../lib/today";
import { Envelope } from "../ui/Envelope";
import { cheer } from "../ui/Pet";
import { KIND_NAME, KIND_ORDER, type Parts, SplitBar } from "../ui/SplitBar";
import { IconAlert } from "../ui/icons";
import { MoneyInput } from "../ui/MoneyInput";
import { useToast } from "../ui/toast";

const names = (list: string[], max = 2) => (list.length <= max ? list.join(", ") : `${list.slice(0, max).join(", ")} +${list.length - max}`);

/** Home: the next paycheque, split into envelopes, with the payday after it in view. */
export function Payday() {
  const today = useToday();
  const toast = useToast();
  const [pay, setPay] = useState<number | null | undefined>(undefined); // undefined: use the usual paycheque
  const [sent, setSent] = useState<number | undefined>(undefined);
  // wait for typing to pause before asking the server to re-plan
  useEffect(() => { const id = setTimeout(() => setSent(pay ?? undefined), 250); return () => clearTimeout(id); }, [pay]);
  const plan = useStable(useQuery(api.paycheques.plan, sent === undefined ? { today } : { today, payCents: sent }));
  const history = useQuery(api.paycheques.history, {});
  const confirm = useMutation(api.paycheques.confirm);

  const [owedEdit, setOwedEdit] = useState<Record<string, number | null>>({});
  const [fundEdit, setFundEdit] = useState<number | null | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  const payday = plan?.payday;
  // a new payday starts from the plan again
  useEffect(() => { setOwedEdit({}); setFundEdit(undefined); setPay(undefined); }, [payday]);

  const view = useMemo(() => {
    if (!plan) return null;
    const s = plan.split;
    const owed = s.owed.map((o) => ({ ...o, cents: o.debtId in owedEdit ? owedEdit[o.debtId] : o.amountCents }));
    const owedCents = owed.reduce((sum, o) => sum + (o.cents ?? 0), 0);
    const emergency = fundEdit === undefined ? s.emergencyCents : fundEdit;
    const free = s.payCents - s.billsCents - s.essentialsCents - owedCents - (emergency ?? 0);
    return { owed, owedCents, emergency, free, invalid: owed.some((o) => o.cents === null) || emergency === null };
  }, [plan, owedEdit, fundEdit]);

  if (plan === undefined) return <Loading />;
  if (plan === null || !view) return null;
  const { split: s, next, profile, emergency } = plan;
  const late = plan.payday < today;
  const paydayText = formatDate(plan.payday, today);
  const windowText = `before ${formatDate(plan.nextPayday, today, false)}`;
  const room = Math.max(0, emergency.targetCents - emergency.balanceCents);
  // how much of this paycheque's free money the next one needs to borrow
  const nextGap = next.split.shortCents + Math.max(0, profile.essentialsCents - next.split.essentialsCents);
  const bigNext = [...next.split.due].sort((a, b) => b.amountCents - a.amountCents)[0];
  const parts: Parts = { bills: s.billsCents, essentials: s.essentialsCents, owed: view.owedCents, emergency: view.emergency ?? 0, free: Math.max(0, view.free) };
  const whole = Math.max(1, s.payCents);

  const record = async () => {
    setBusy(true);
    const ok = await toast.attempt(
      () => confirm({ today, amountCents: s.payCents, owed: view.owed.filter((o) => (o.cents ?? 0) > 0).map((o) => ({ debtId: o.debtId as Id<"debts">, amountCents: o.cents! })), emergencyCents: view.emergency ?? 0 }),
      (r) => `Split recorded. Your next payday is ${formatDate(r.nextPayday, today)}.`,
    );
    setBusy(false);
    if (ok) { cheer(); window.scrollTo({ top: 0, behavior: "smooth" }); }
  };

  return (
    <div className="page">
      <div className="stub">
        <div className="stub-tab"><span className="small">{late ? "Payday was" : "Payday"}</span><b>{relativeDay(plan.payday, today)}</b></div>
        <div className="stub-main">
          <div>
            <h1>{paydayText}</h1>
            <p className="muted">{profile.name}, here's where this paycheque goes.</p>
          </div>
          <div className="stub-pay">
            <label className="label" htmlFor="paycheque">This paycheque</label>
            <MoneyInput id="paycheque" value={pay === undefined ? profile.payCents : pay} onChange={setPay} />
          </div>
        </div>
        <div className="stub-split">
          <SplitBar parts={parts} />
          <div className="legend">{KIND_ORDER.filter((k) => parts[k] > 0).map((k) => <span key={k}><i className={`dot k-${k}`} />{KIND_NAME[k]} <b>{Math.round((parts[k] / whole) * 100)}%</b></span>)}</div>
        </div>
      </div>

      <section className="section" aria-label="The split">
        <div className="envelopes">
          <Envelope kind="bills" cents={s.billsCents} note={s.due.length ? `${s.due.length} due ${windowText}` : `nothing due ${windowText}`} short={s.shortCents > 0} />
          <Envelope kind="essentials" cents={s.essentialsCents} note="groceries, gas, transit" short={s.trimmed.includes("essentials")} />
          <Envelope kind="owed" cents={view.owedCents} note={view.owed.length ? names(view.owed.map((o) => o.person)) : "nobody right now"} />
          <Envelope kind="emergency" cents={view.emergency ?? 0} note={`${formatMoney(emergency.balanceCents, { trim: true })} of ${formatMoney(emergency.targetCents, { trim: true })} saved`} />
          <Envelope kind="free" cents={Math.max(0, view.free)} note="yours, guilt-free" short={view.free < 0} />
        </div>
        {s.shortCents > 0 && (
          <div className="notice" role="alert"><IconAlert /><div><b>This paycheque is {formatMoney(s.shortCents)} short of the bills due {windowText}.</b>Decide which bill can wait, or move money from savings, before payday.</div></div>
        )}
        {s.shortCents === 0 && s.trimmed.length > 0 && (
          <div className="notice calm"><IconAlert /><div><b>Tight paycheque.</b>Bills are covered, but there wasn't enough for the full {s.trimmed.map((t) => (t === "owed" ? "payments to people" : t === "emergency" ? "emergency fund amount" : "essentials")).join(" and the ")}.</div></div>
        )}
      </section>

      <div className="cols">
        <section className="section">
          <div className="section-head"><h2><i className="dot k-bills" />Bills this paycheque covers</h2><Link to="/app/bills" className="small">All bills</Link></div>
          {s.due.length === 0 ? (
            <p className="muted">Nothing comes due {windowText}.</p>
          ) : (
            <ul className="rows">
              {s.due.map((d) => (
                <li key={`${d.billId}${d.dueDate}`}>
                  <span className={`when${d.overdue ? " late" : ""}`}><b>{Number(d.dueDate.slice(8))}</b><span>{formatDate(d.dueDate, undefined, false).split(" ")[0]}</span></span>
                  <span className="what"><b>{d.name}</b><small>{d.overdue ? <span className="late">Overdue since {formatDate(d.dueDate, today)}</span> : `Due ${relativeDay(d.dueDate, today)}`}{d.autopay && <span className="tag">Autopay</span>}</small></span>
                  <span className="amt">{formatMoney(d.amountCents)}</span>
                </li>
              ))}
            </ul>
          )}
          {s.due.length > 0 && <div className="total-row"><span>Set aside for bills</span><span>{formatMoney(s.billsCents)}</span></div>}
          {s.before.length > 0 && <p className="muted small">Due before payday, from your last paycheque: {s.before.map((d) => `${d.name} (${formatMoney(d.amountCents, { trim: true })}, ${formatDate(d.dueDate, today, false)})`).join(", ")}.</p>}
        </section>

        <section className="section">
          <h2>On payday</h2>
          <div className="card">
            {view.owed.length === 0 && room === 0 && <p className="muted">Nobody to pay back and the emergency fund is full. Everything after bills and essentials is yours.</p>}
            {view.owed.map((o) => (
              <div className="pair" key={o.debtId}>
                <label htmlFor={`owed-${o.debtId}`}><i className="dot k-owed" /><span><b>Pay {o.person}</b>{o.amountCents < o.plannedCents && <small className="muted" style={{ display: "block" }}>Planned {formatMoney(o.plannedCents, { trim: true })}</small>}</span></label>
                <MoneyInput id={`owed-${o.debtId}`} value={o.cents} onChange={(c) => setOwedEdit((m) => ({ ...m, [o.debtId]: c }))} />
              </div>
            ))}
            {room > 0 && (
              <div className="pair">
                <label htmlFor="fund"><i className="dot k-emergency" /><span><b>Emergency fund</b><small className="muted" style={{ display: "block" }}>{formatMoney(room, { trim: true })} to go</small></span></label>
                <MoneyInput id="fund" value={view.emergency} onChange={setFundEdit} />
              </div>
            )}
            <div className="pair" style={{ borderTop: "1px solid var(--line-2)", paddingTop: 14 }}>
              <b style={{ display: "flex", alignItems: "center", gap: 10 }}><i className="dot k-free" />Free to spend</b><span className={`num${view.free < 0 ? " late" : ""}`} style={{ fontSize: "1.25rem" }}>{formatMoney(view.free)}</span>
            </div>
            {view.free < 0 && <p className="form-error" role="alert">That's {formatMoney(-view.free)} more than this paycheque. Lower an amount above.</p>}
            <button className="btn wide" onClick={record} disabled={busy || view.invalid || view.free < 0 || s.payCents <= 0}>{busy ? "Recording" : "I got paid: record this split"}</button>
            <p className="muted small">Recording logs the payments above and moves on to the next payday. Bills stay on your list until you mark them paid.</p>
          </div>
        </section>
      </div>

      <section className="section">
        <div className="section-head"><h2>The paycheque after</h2><span className="muted">{formatDate(next.payday, today)}</span></div>
        {nextGap > 0 ? (
          <div className="notice" role="note"><IconAlert /><div><b>Keep {formatMoney(nextGap, { trim: true })} of this paycheque for it.</b>{formatMoney(next.split.due.reduce((a, d) => a + d.amountCents, 0), { trim: true })} of bills come due then{bigNext ? `, including ${bigNext.name} (${formatMoney(bigNext.amountCents, { trim: true })})` : ""}. A usual paycheque won't cover that and essentials on its own.</div></div>
        ) : (
          <p className="muted">{next.split.due.length ? `${formatMoney(next.split.billsCents, { trim: true })} of bills come due (${names(next.split.due.map((d) => d.name), 3)}), leaving ${formatMoney(next.split.freeCents, { trim: true })} free.` : `No bills come due, leaving ${formatMoney(next.split.freeCents, { trim: true })} free.`}</p>
        )}
      </section>

      {history && history.length > 0 && (
        <section className="section">
          <h2>Past paycheques</h2>
          <ul className="rows plain past">
            {history.slice(0, 6).map((p) => (
              <li key={p._id}>
                <span className="what"><b>{formatDate(p.date, today)}</b><small>Bills {formatMoney(p.billsCents, { trim: true })}, essentials {formatMoney(p.essentialsCents, { trim: true })}, paid back {formatMoney(p.owedCents, { trim: true })}, saved {formatMoney(p.emergencyCents, { trim: true })}, free {formatMoney(p.freeCents, { trim: true })}</small><SplitBar thin parts={{ bills: p.billsCents, essentials: p.essentialsCents, owed: p.owedCents, emergency: p.emergencyCents, free: p.freeCents }} /></span>
                <span className="amt">{formatMoney(p.amountCents)}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

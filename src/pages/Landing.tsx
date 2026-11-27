import { useConvexAuth } from "convex/react";
import { useEffect, useMemo, useRef, useState } from "react";
import { Link, Navigate } from "react-router-dom";
import { addDays, formatDate } from "../../convex/lib/dates";
import { formatMoney } from "../../convex/lib/money";
import { planSplit } from "../../convex/lib/split";
import { reducedMotion, useSmooth } from "../lib/smooth";
import { useToday } from "../lib/today";
import { Envelope } from "../ui/Envelope";
import { Logo } from "../ui/icons";
import { Pet } from "../ui/Pet";
import { SplitBar } from "../ui/SplitBar";
import { ThemeToggle } from "../ui/ThemeToggle";

const REST_PAY = 184500;

/** The public page. Its centrepiece is the real split logic, running on a sample paycheque you can drag. */
export function Landing() {
  const { isLoading, isAuthenticated } = useConvexAuth();
  const today = useToday();
  const [pay, setPay] = useState(REST_PAY);
  // with motion on, the page waits hidden for its load-in sequence, and the envelopes start empty
  const [moving] = useState(() => !reducedMotion());
  const [ready, setReady] = useState(!moving);
  const [dealt, setDealt] = useState(!moving);
  const root = useRef<HTMLDivElement>(null);
  const signedIn = !isLoading && isAuthenticated;

  useEffect(() => {
    if (!moving || signedIn || !root.current) return;
    let stop: (() => void) | undefined, gone = false;
    const show = () => { setReady(true); };
    // if the motion code is slow to arrive or fails, show the page anyway
    const fallback = setTimeout(() => { show(); setDealt(true); }, 2500);
    import("../lib/landingMotion")
      .then((m) => m.startLandingMotion(root.current!, { cancelled: () => gone, deal: () => setDealt(true), setPay, restPay: REST_PAY }))
      .then((motion) => { clearTimeout(fallback); if (gone) motion.stop(); else { stop = motion.stop; show(); } })
      .catch(() => { clearTimeout(fallback); show(); setDealt(true); });
    return () => { gone = true; clearTimeout(fallback); stop?.(); };
  }, [moving, signedIn]);

  const sample = useMemo(() => {
    const payday = addDays(today, 3), next = addDays(payday, 14);
    return planSplit({
      payCents: pay, payday, nextPayday: next,
      bills: [
        { id: "1", name: "Phone", amountCents: 6500, nextDue: addDays(payday, 2), cadence: "monthly" },
        { id: "2", name: "Car insurance", amountCents: 21000, nextDue: addDays(payday, 6), cadence: "monthly" },
        { id: "3", name: "Hydro", amountCents: 8800, nextDue: addDays(payday, 9), cadence: "monthly" },
        { id: "4", name: "Rent", amountCents: 145000, nextDue: addDays(payday, 17), cadence: "monthly" },
      ],
      debts: [{ id: "d", person: "Rafi", remainingCents: 40000, perPayCents: 10000 }],
      essentialsCents: 42000,
      emergency: { balanceCents: 85000, targetCents: 300000, perPayCents: 15000 },
    });
  }, [pay, today]);

  const shown = {
    bills: useSmooth(dealt ? sample.billsCents : 0), essentials: useSmooth(dealt ? sample.essentialsCents : 0), owed: useSmooth(dealt ? sample.owedCents : 0),
    emergency: useSmooth(dealt ? sample.emergencyCents : 0), free: useSmooth(dealt ? sample.freeCents : 0),
  };

  if (signedIn) return <Navigate to="/app" replace />;

  const story = sample.shortCents > 0
    ? `This one can't cover the bills: it's ${formatMoney(sample.shortCents, { trim: true })} short. Loonie tells you before payday, not after.`
    : sample.trimmed.includes("essentials") ? "Bills are paid, but groceries and gas get squeezed. Nothing goes to Rafi or savings this time."
    : sample.trimmed.includes("owed") ? "Bills and essentials are covered. Rafi gets what's left, and the emergency fund waits."
    : sample.trimmed.includes("emergency") ? `Bills, essentials and Rafi are covered. The emergency fund gets ${formatMoney(sample.emergencyCents, { trim: true })} instead of $150.`
    : `Everything is covered, and ${formatMoney(sample.freeCents, { trim: true })} is yours to spend without doing the maths in your head.`;

  return (
    <div className={`land${ready ? "" : " pre"}`} ref={root}>
      <header className="land-nav">
        <Link to="/" className="brand"><Logo />Loonie</Link>
        <nav className="actions"><ThemeToggle /><Link to="/signin" className="btn quiet sm">Sign in</Link><Link to="/demo" className="btn sm">Open the demo</Link></nav>
      </header>

      <main>
        <section className="hero">
          <h1>Give every paycheque a plan before it lands.</h1>
          <p className="hero-sub">Loonie splits each paycheque into bills, essentials, people you owe and an emergency fund. What's left is yours to spend.</p>
          <div className="actions"><Link to="/signin?new=1" className="btn">Create your account</Link><Link to="/demo" className="btn quiet">Look around the demo</Link></div>
        </section>

        <section className="try" aria-label="Try the split">
          <div className="stub">
            <div className="stub-tab"><span className="small">Payday</span><b>in 3 days</b></div>
            <div className="stub-main">
              <label className="try-slider" htmlFor="try-pay">
                <span>Drag the paycheque <b className="num">{formatMoney(pay, { trim: true })}</b></span>
                <input id="try-pay" type="range" min={20000} max={260000} step={500} value={pay} onChange={(e) => setPay(Number(e.target.value))} aria-valuetext={formatMoney(pay, { trim: true })} />
              </label>
            </div>
            <div className="stub-split"><SplitBar parts={shown} /></div>
          </div>
          <div className="envelopes">
            <Envelope kind="bills" cents={shown.bills} note={`${sample.due.length} due before ${formatDate(addDays(today, 17), today, false)}`} short={sample.shortCents > 0} />
            <Envelope kind="essentials" cents={shown.essentials} note="groceries, gas, transit" short={sample.trimmed.includes("essentials")} />
            <Envelope kind="owed" cents={shown.owed} note="Rafi" />
            <Envelope kind="emergency" cents={shown.emergency} note="$850 of $3,000 saved" />
            <Envelope kind="free" cents={shown.free} note="yours, guilt-free" />
          </div>
          <div className="try-talk"><Pet mood={sample.shortCents > 0 ? "worried" : sample.trimmed.length > 0 ? "okay" : "happy"} size={84} /><p className="try-story" aria-live="polite">{story}</p></div>
        </section>

        <section className="points">
          <article>
            <h2>Bills by the day they're due</h2>
            <p>Each paycheque covers what comes due before the next one. Loonie also looks one payday ahead, so the rent paycheque never surprises you.</p>
            <ul className="rows">
              {sample.due.slice(0, 3).map((d) => (
                <li key={d.billId}><span className="when"><b>{Number(d.dueDate.slice(8))}</b><span>{formatDate(d.dueDate, undefined, false).split(" ")[0]}</span></span><span className="what"><b>{d.name}</b></span><span className="amt">{formatMoney(d.amountCents, { trim: true })}</span></li>
              ))}
            </ul>
          </article>
          <article>
            <h2>Pay people back without the awkwardness</h2>
            <p>Borrowed from a friend or family? Set an amount per paycheque. Loonie keeps the running total, so you both know exactly where things stand.</p>
            <div className="point-owed"><div className="pair"><b style={{ display: "flex", alignItems: "center", gap: 10 }}><span className="avatar k-owed" aria-hidden>R</span>Rafi</b><span><b className="num">$400</b> <span className="muted small">left of $600</span></span></div><div className="meter k-owed"><i style={{ width: "33%" }} /></div><p className="muted small">$100 from each paycheque, 4 to go.</p></div>
          </article>
          <article>
            <h2>Your bank statement, read on your device</h2>
            <p>Drop in a CSV or PDF from your bank. It's read in your browser, sorted into categories by rules you can see and change, and your subscriptions are picked out for you.</p>
            <ul className="tx point-tx">
              <li><span className="d">Nov 4</span><span className="desc">NETFLIX.COM 866-579-7172</span><span className="c"><span className="tag violet">Subscriptions</span></span><span className="a">−$20.99</span></li>
              <li><span className="d">Nov 6</span><span className="desc">LOBLAWS #1021 OTTAWA</span><span className="c"><span className="tag green">Groceries</span></span><span className="a">−$86.40</span></li>
              <li><span className="d">Nov 13</span><span className="desc">PAYROLL DEPOSIT</span><span className="c"><span className="tag">Income</span></span><span className="a in">+$1,845.22</span></li>
            </ul>
          </article>
        </section>

        <section className="built">
          <h2>How it's built</h2>
          <p>Loonie is a full-stack project by <a href="https://github.com/imonyousuf" target="_blank" rel="noopener">Imon Yousuf</a>, who built it to run his own paycheques.</p>
          <dl>
            <div><dt>Front end</dt><dd>React and TypeScript, with a phone layout and a desktop layout.</dd></div>
            <div><dt>Back end</dt><dd>Convex: a live database, email and password sign-in, and server functions that check every row belongs to the person asking.</dd></div>
            <div><dt>Money logic</dt><dd>Whole cents and calendar dates, shared by the browser and the server, so both always agree.</dd></div>
            <div><dt>Statements</dt><dd>CSV and PDF parsers written from scratch. They work out each bank's columns and never send your file anywhere.</dd></div>
            <div><dt>Tests</dt><dd>80 automated tests cover the split, the parsers and the back end, including that one person can never read another's data.</dd></div>
          </dl>
        </section>
      </main>

      <footer className="land-foot">
        <span>Loonie is a personal project, not financial advice.</span>
        <span>The demo's sample data is deleted after a day.</span>
      </footer>
    </div>
  );
}

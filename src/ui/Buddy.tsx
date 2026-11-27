import { useQuery } from "convex/react";
import { useEffect, useMemo, useRef, useState } from "react";
import { api } from "../../convex/_generated/api";
import { formatMoney } from "../../convex/lib/money";
import { usePrefs } from "../lib/prefs";
import { useToday } from "../lib/today";
import { Pet, type Mood } from "./Pet";

const CHEERS = ["Nice one!", "Look at you go.", "One less thing to carry.", "That's how it's done.", "Chirp chirp! Sorted."];
const PATS = ["Hehe, that tickles.", "Chirp!", "I like you too.", "Again, again!", "Best part of my day."];
const pick = (list: string[]) => list[Math.floor(Math.random() * list.length)];

/** The pet's spot in the app. It reads the same plan the Payday screen does and says the one thing worth knowing. */
export function Buddy() {
  const { pet, petName } = usePrefs();
  return pet ? <Perch name={petName} /> : null;
}

function Perch({ name }: { name: string }) {
  const today = useToday();
  const plan = useQuery(api.paycheques.plan, { today });
  const [hour] = useState(() => new Date().getHours());
  const [burst, setBurst] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const timers = useRef<{ burst?: number; open?: number }>({});

  const { mood, line } = useMemo<{ mood: Mood; line: string }>(() => {
    if (!plan) return { mood: "okay", line: `Hi, I'm ${name}. I keep an eye on your envelopes.` };
    const s = plan.split, money = (c: number) => formatMoney(c, { trim: true });
    const overdue = [...s.before, ...s.due].find((d) => d.dueDate < today);
    if (overdue) return { mood: "worried", line: `${overdue.name} is overdue. Can we sort it today?` };
    if (s.shortCents > 0) return { mood: "worried", line: `This paycheque is ${money(s.shortCents)} short of the bills. Let's pick what can wait.` };
    if (hour >= 23 || hour < 5) return { mood: "sleepy", line: "Zzz… your plan is tucked in. So am I." };
    if (plan.payday <= today) return { mood: "happy", line: "It's payday! Record the split when it lands." };
    const gap = plan.next.split.shortCents + Math.max(0, plan.profile.essentialsCents - plan.next.split.essentialsCents);
    if (gap > 0) return { mood: "okay", line: `Tuck ${money(gap)} away from this one. The paycheque after has big bills.` };
    if (s.trimmed.length > 0) return { mood: "okay", line: "Tight one, but the bills are covered." };
    return { mood: "happy", line: s.freeCents > 0 ? `Everything's covered. ${money(s.freeCents)} is yours, guilt-free.` : "Everything's covered this paycheque." };
  }, [plan, today, hour, name]);

  const show = (ms: number) => { setOpen(true); window.clearTimeout(timers.current.open); timers.current.open = window.setTimeout(() => setOpen(false), ms); };
  const celebrate = (words: string) => { setBurst(words); show(4000); window.clearTimeout(timers.current.burst); timers.current.burst = window.setTimeout(() => setBurst(null), 2400); };

  // on a phone the speech bubble pops up when there's something new to say, then gets out of the way
  useEffect(() => { show(6000); }, [line]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const onCheer = () => celebrate(pick(CHEERS));
    window.addEventListener("envelope:cheer", onCheer);
    const held = timers.current;
    return () => { window.removeEventListener("envelope:cheer", onCheer); window.clearTimeout(held.burst); window.clearTimeout(held.open); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className={`buddy${open ? " open" : ""}`}>
      <p className="buddy-say" key={burst ?? line} aria-live="polite">{burst ?? line}</p>
      <button className="buddy-pet" onClick={() => celebrate(pick(PATS))} aria-label={`Pat ${name}`}><Pet mood={mood} cheering={burst !== null} /></button>
      <span className="buddy-name">{name}</span>
    </div>
  );
}

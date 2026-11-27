import type { ReactNode } from "react";
import { formatMoney } from "../../convex/lib/money";
import { IconBills, IconFood, IconFree, IconFund, IconOwed } from "./icons";

export type EnvelopeKind = "bills" | "essentials" | "owed" | "emergency" | "free";

export const KIND_ICON: Record<EnvelopeKind, ReactNode> = { bills: <IconBills />, essentials: <IconFood />, owed: <IconOwed />, emergency: <IconFund />, free: <IconFree /> };
const NAMES: Record<EnvelopeKind, string> = { bills: "Bills", essentials: "Essentials", owed: "People owed", emergency: "Emergency", free: "Free to spend" };

/** One envelope, in its own colour: a sealed flap, its name, and the amount inside. */
export function Envelope({ kind, cents, note, short }: { kind: EnvelopeKind; cents: number; note?: string; short?: boolean }) {
  return (
    <div className={`env k-${kind}${short ? " short" : ""}${cents === 0 ? " is-empty" : ""}`}>
      <svg className="env-flap" viewBox="0 0 100 40" preserveAspectRatio="none" aria-hidden><path d="M0 0H100L55.500 37.200Q50 41.600 44.500 37.200Z" /></svg>
      <span className="env-seal">{KIND_ICON[kind]}</span>
      {short && <span className="env-flag">Short</span>}
      <span className="env-name">{NAMES[kind]}</span>
      <span className="env-amount">{formatMoney(cents, { trim: true })}</span>
      {note && <span className="env-note">{note}</span>}
    </div>
  );
}

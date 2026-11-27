import { formatMoney } from "../../convex/lib/money";
import type { EnvelopeKind } from "./Envelope";

export type Parts = Record<EnvelopeKind, number>;
export const KIND_ORDER: EnvelopeKind[] = ["bills", "essentials", "owed", "emergency", "free"];
export const KIND_NAME: Record<EnvelopeKind, string> = { bills: "Bills", essentials: "Essentials", owed: "People owed", emergency: "Emergency", free: "Free to spend" };

/** A paycheque drawn as one bar, each envelope's share in its colour. */
export function SplitBar({ parts, thin }: { parts: Parts; thin?: boolean }) {
  const shown = KIND_ORDER.filter((k) => parts[k] > 0);
  const label = shown.length ? shown.map((k) => `${KIND_NAME[k]} ${formatMoney(parts[k], { trim: true })}`).join(", ") : "Nothing split yet";
  return (
    <div className={`split${thin ? " thin" : ""}`} role="img" aria-label={label}>
      {shown.length === 0 ? <i className="split-none" /> : shown.map((k) => <i key={k} className={`k-${k}`} style={{ flexGrow: parts[k] }} />)}
    </div>
  );
}

import { useEffect, useState } from "react";
import { parseMoney } from "../../convex/lib/money";

const show = (cents: number | null) => (cents === null ? "" : (cents / 100).toFixed(2).replace(/\.00$/, ""));

/** A dollar amount field that works in cents. Reports null while what's typed isn't an amount. */
export function MoneyInput({ value, onChange, id, required, placeholder, label, autoFocus }: { value: number | null; onChange: (cents: number | null) => void; id?: string; required?: boolean; placeholder?: string; label?: string; autoFocus?: boolean }) {
  const [text, setText] = useState(show(value));
  // follow the value when it's changed from outside (a reset, a loaded record), not on every keystroke
  useEffect(() => { if (parseMoney(text) !== value) setText(show(value)); }, [value]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div className="money">
      <span aria-hidden>$</span>
      <input
        id={id} className="input" inputMode="decimal" autoComplete="off" required={required} placeholder={placeholder ?? "0"} aria-label={label} autoFocus={autoFocus}
        value={text}
        onChange={(e) => { setText(e.target.value); const c = parseMoney(e.target.value); onChange(c !== null && c >= 0 ? c : null); }}
        onBlur={() => { const c = parseMoney(text); if (c !== null && c >= 0) setText(show(c)); }}
      />
    </div>
  );
}

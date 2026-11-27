import { useEffect, useRef, useState } from "react";

export const reducedMotion = () => typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Glides a dollar amount (in cents) to each new value instead of snapping, in whole dollars along the way. */
export function useSmooth(target: number, ms = 480): number {
  const [value, setValue] = useState(target);
  const at = useRef(target);
  useEffect(() => {
    if (reducedMotion() || at.current === target) { at.current = target; setValue(target); return; }
    const from = at.current, t0 = performance.now();
    let id = 0;
    const step = (now: number) => {
      const k = Math.min(1, (now - t0) / ms);
      const eased = 1 - Math.pow(1 - k, 3);
      at.current = from + (target - from) * eased;
      setValue(k < 1 ? Math.round(at.current / 100) * 100 : target);
      if (k < 1) id = requestAnimationFrame(step); else at.current = target;
    };
    id = requestAnimationFrame(step);
    return () => cancelAnimationFrame(id);
  }, [target, ms]);
  return value;
}

import { useRef } from "react";

/** Keeps showing the last loaded value while a query reloads with new arguments, so screens don't blink. */
export function useStable<T>(value: T | undefined): T | undefined {
  const last = useRef<T | undefined>(undefined);
  if (value !== undefined) last.current = value;
  return value !== undefined ? value : last.current;
}

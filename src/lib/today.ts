import { useEffect, useState } from "react";
import { localToday, type ISODate } from "../../convex/lib/dates";

/** Today's date where the person is, kept current if the tab stays open past midnight. */
export function useToday(): ISODate {
  const [today, setToday] = useState(localToday);
  useEffect(() => {
    const tick = () => setToday(localToday());
    const id = setInterval(tick, 60_000);
    document.addEventListener("visibilitychange", tick);
    return () => { clearInterval(id); document.removeEventListener("visibilitychange", tick); };
  }, []);
  return today;
}

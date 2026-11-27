import { createContext, useCallback, useContext, useRef, useState, type ReactNode } from "react";
import { message } from "../lib/errors";

interface Toast { id: number; text: string; bad?: boolean; action?: { label: string; run: () => void } }
interface Api {
  say: (text: string, action?: Toast["action"]) => void;
  /** Runs a request; shows the server's message if it fails. Returns whether it worked. */
  attempt: <T>(work: () => Promise<T>, done?: string | ((result: T) => string | void)) => Promise<boolean>;
}
const Ctx = createContext<Api | null>(null);

export function Toasts({ children }: { children: ReactNode }) {
  const [list, setList] = useState<Toast[]>([]);
  const next = useRef(1);
  const push = useCallback((t: Omit<Toast, "id">) => {
    const id = next.current++;
    setList((l) => [...l.slice(-2), { ...t, id }]);
    setTimeout(() => setList((l) => l.filter((x) => x.id !== id)), t.action ? 7000 : 4000);
  }, []);
  const say = useCallback<Api["say"]>((text, action) => push({ text, action }), [push]);
  const attempt = useCallback<Api["attempt"]>(async (work, done) => {
    try {
      const result = await work();
      const text = typeof done === "function" ? done(result) : done;
      if (text) push({ text });
      return true;
    } catch (e) {
      push({ text: message(e), bad: true });
      return false;
    }
  }, [push]);
  return (
    <Ctx.Provider value={{ say, attempt }}>
      {children}
      <div className="toasts" role="status" aria-live="polite">
        {list.map((t) => (
          <div key={t.id} className={`toast${t.bad ? " bad" : ""}`}>
            <span>{t.text}</span>
            {t.action && <button className="link" onClick={() => { t.action!.run(); setList((l) => l.filter((x) => x.id !== t.id)); }}>{t.action.label}</button>}
          </div>
        ))}
      </div>
    </Ctx.Provider>
  );
}

export function useToast(): Api {
  const api = useContext(Ctx);
  if (!api) throw new Error("useToast needs <Toasts>");
  return api;
}

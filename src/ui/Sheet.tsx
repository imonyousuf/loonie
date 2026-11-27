import { useEffect, useRef, type ReactNode } from "react";
import { IconX } from "./icons";

/** A modal dialog built on the browser's own <dialog>: focus is trapped and Escape closes it. */
export function Sheet({ title, onClose, children, wide }: { title: string; onClose: () => void; children: ReactNode; wide?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (d && !d.open) d.showModal();
    return () => d?.close();
  }, []);
  return (
    <dialog ref={ref} className={`sheet${wide ? " wide" : ""}`} onCancel={(e) => { e.preventDefault(); onClose(); }} onClick={(e) => { if (e.target === ref.current) onClose(); }}>
      <div className="sheet-head">
        <h2>{title}</h2>
        <button type="button" className="icon-btn" onClick={onClose} aria-label="Close"><IconX width={20} height={20} /></button>
      </div>
      <div className="sheet-body">{children}</div>
    </dialog>
  );
}

"use client";
import { useEffect, useRef, useState, type ReactNode } from "react";
import css from "./Menu.module.css";

/** C-17: a button that opens a short list of links or buttons. */
export function Menu({ button, label, heading, children }: { button: ReactNode; label?: string; heading?: ReactNode; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open) return;
    const outside = (event: Event) => !root.current?.contains(event.target as Node) && setOpen(false);
    document.addEventListener("pointerdown", outside);
    document.addEventListener("focusin", outside);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("focusin", outside);
    };
  }, [open]);
  return (
    <div
      ref={root}
      className={css.root}
      onKeyDown={(event) => {
        if (event.key !== "Escape" || !open) return;
        setOpen(false);
        trigger.current?.focus();
      }}
    >
      <button ref={trigger} type="button" className={css.trigger} aria-expanded={open} aria-label={label} onClick={() => setOpen(!open)}>
        {button}
      </button>
      {open && (
        <div className={css.list} onClick={(event) => (event.target as Element).closest("a, button") && setOpen(false)}>
          {heading && <div className={css.heading}>{heading}</div>}
          {children}
        </div>
      )}
    </div>
  );
}

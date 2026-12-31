"use client";
import { useEffect, useId, useRef, type ReactNode } from "react";
import { Button } from "../Button/index.tsx";
import css from "./Dialog.module.css";

type Props = { open: boolean; title: string; children: ReactNode; keep: string; confirm: string; busyLabel: string; busy?: boolean; onClose: () => void; onConfirm: () => void };

/** C-16. The browser returns focus to the control that opened it. */
export function Dialog({ open, title, children, keep, confirm, busyLabel, busy, onClose, onConfirm }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const id = useId();
  useEffect(() => {
    const element = dialog.current;
    if (open && !element?.open) element?.showModal();
    if (!open && element?.open) element.close();
  }, [open]);
  return (
    <dialog ref={dialog} className={css.dialog} aria-labelledby={id} onClose={onClose}>
      <h2 id={id}>{title}</h2>
      <div className={css.body}>{children}</div>
      <div className="row">
        {/* The first control gets focus, so the safe button comes first. */}
        <Button variant="second" onClick={onClose}>
          {keep}
        </Button>
        <Button variant="danger" busy={busy} onClick={onConfirm}>
          {busy ? busyLabel : confirm}
        </Button>
      </div>
    </dialog>
  );
}

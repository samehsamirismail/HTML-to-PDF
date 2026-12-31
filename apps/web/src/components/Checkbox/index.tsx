"use client";
import { useId, type ReactNode } from "react";
import { Icon } from "../Icon/index.tsx";
import css from "./Checkbox.module.css";

/** C-07 */
export function Checkbox({ checked, onValue, unavailable, error, children }: { checked: boolean; onValue: (checked: boolean) => void; unavailable?: boolean; error?: string; children: ReactNode }) {
  const id = useId();
  return (
    <div>
      <label className={css.row} data-off={unavailable || undefined}>
        <input type="checkbox" checked={checked} disabled={unavailable} aria-invalid={error ? true : undefined} aria-describedby={error ? id : undefined} onChange={(event) => onValue(event.target.checked)} />
        <span className={css.text}>{children}</span>
      </label>
      {error && (
        <div className={css.error} id={id}>
          <Icon name="circle-x" />
          {error}
        </div>
      )}
    </div>
  );
}

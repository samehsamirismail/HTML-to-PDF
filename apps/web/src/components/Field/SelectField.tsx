"use client";
import { useId } from "react";
import css from "./Field.module.css";

export function SelectField({ label, value, options, onValue }: { label: string; value: string; options: [value: string, label: string][]; onValue: (value: string) => void }) {
  const id = useId();
  return (
    <div className={css.field}>
      <label className={css.label} htmlFor={id}>
        {label}
      </label>
      <select id={id} className={css.input} value={value} onChange={(event) => onValue(event.target.value)}>
        {options.map(([key, text]) => (
          <option key={key} value={key}>
            {text}
          </option>
        ))}
      </select>
    </div>
  );
}

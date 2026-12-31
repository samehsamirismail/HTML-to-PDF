"use client";
import { useId } from "react";
import css from "./ChoiceGroup.module.css";

type Choice<T extends string> = { value: T; label: string; text?: string };

/** C-06. Native radio buttons, so arrow keys work without script. */
export function ChoiceGroup<T extends string>({ legend, choices, value, onValue, note }: { legend: string; choices: Choice<T>[]; value: T; onValue: (value: T) => void; note?: string }) {
  const name = useId();
  return (
    <fieldset className={css.group}>
      <legend className={css.legend}>{legend}</legend>
      <div className={css.tiles}>
        {choices.map((choice) => (
          <label key={choice.value} className={css.tile}>
            <input type="radio" name={name} checked={value === choice.value} onChange={() => onValue(choice.value)} />
            <span>
              <span className={css.label}>{choice.label}</span>
              {choice.text && <span className={css.text}>{choice.text}</span>}
            </span>
          </label>
        ))}
      </div>
      {note && <p className={css.note}>{note}</p>}
    </fieldset>
  );
}

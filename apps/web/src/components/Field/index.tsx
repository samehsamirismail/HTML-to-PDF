"use client";
import { useTranslations } from "next-intl";
import { useId, useState, type InputHTMLAttributes, type ReactNode } from "react";
import { IconButton } from "../Button/index.tsx";
import { Icon } from "../Icon/index.tsx";
import css from "./Field.module.css";

export type FieldProps = Omit<InputHTMLAttributes<HTMLInputElement>, "onChange" | "value"> & {
  label: string;
  hint?: ReactNode;
  error?: string;
  value: string;
  onValue: (value: string) => void;
  large?: boolean;
  /** Something on the same row, such as the button of the address field. */
  beside?: ReactNode;
  before?: ReactNode;
  width?: "code";
};

/** C-04: label, hint, input, message. */
export function Field({ label, hint, error, onValue, large, beside, before, width, ...input }: FieldProps) {
  const id = useId();
  const described = [hint && `${id}-hint`, error && `${id}-error`].filter(Boolean).join(" ");
  return (
    <div className={css.field}>
      <label className={css.label} htmlFor={id}>
        {label}
      </label>
      {hint && (
        <div className={css.hint} id={`${id}-hint`}>
          {hint}
        </div>
      )}
      <div className={beside ? css.withButton : css.row}>
        {before}
        <input {...input} id={id} className={css.input} data-large={large || undefined} data-width={width} aria-invalid={error ? true : undefined} aria-describedby={described || undefined} onChange={(event) => onValue(event.target.value)} />
        {beside}
      </div>
      {error && (
        <div className={css.error} id={`${id}-error`}>
          <Icon name="circle-x" />
          {error}
        </div>
      )}
    </div>
  );
}

/** C-09 */
export function PasswordField({ isNew, ...props }: FieldProps & { isNew?: boolean }) {
  const t = useTranslations("auth");
  const [shown, setShown] = useState(false);
  return (
    <Field
      {...props}
      dir="ltr"
      type={shown ? "text" : "password"}
      autoComplete={isNew ? "new-password" : "current-password"}
      autoCapitalize="none"
      spellCheck={false}
      hint={isNew ? t("passwordHint") : props.hint}
      beside={<IconButton icon={shown ? "eye-off" : "eye"} label={t("showPassword")} aria-pressed={shown} onClick={() => setShown(!shown)} />}
    />
  );
}

/** Arabic-Indic and Persian digits become 0 to 9 (C-08, C-10). */
export const plainDigits = (text: string) =>
  text.replace(/[\u0660-\u0669\u06f0-\u06f9]/g, (digit) => String(digit.charCodeAt(0) & 15));

/** DAT-03: the international form, or null. */
export function saudiMobile(typed: string): string | null {
  const digits = plainDigits(typed).replace(/[\s()+-]/g, "").replace(/^(00)?966/, "").replace(/^0/, "");
  return /^5\d{8}$/.test(digits) ? `+966${digits}` : null;
}

/** C-10 */
export function MobileField(props: Omit<FieldProps, "label">) {
  const t = useTranslations("auth");
  return <Field {...props} label={t("mobileNumber")} hint={t("mobileHint")} dir="ltr" type="tel" autoComplete="tel-national" before={<span className={css.prefix}>+966</span>} />;
}

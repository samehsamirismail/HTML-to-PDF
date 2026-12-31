"use client";
import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { Button } from "../Button/index.tsx";
import { Field, plainDigits, type FieldProps } from "../Field/index.tsx";
import css from "./CodeField.module.css";

const LIFETIME = 5 * 60;
const GAP = 60;

type Props = Omit<FieldProps, "label"> & {
  /** Left out for the authenticator app, which has no resend and no countdown. */
  timer?: { sentAt: number; onResend: () => void; busy: boolean };
};

/** C-08: one input for all 6 digits. */
export function CodeField({ timer, onValue, ...props }: Props) {
  const t = useTranslations("auth");
  return (
    <div className={css.code}>
      <Field
        {...props}
        label={t("codeLabel")}
        dir="ltr"
        inputMode="numeric"
        autoComplete="one-time-code"
        maxLength={12}
        width="code"
        onValue={(text) => onValue(plainDigits(text).replace(/\D/g, "").slice(0, 6))}
      />
      {timer && <Countdown key={timer.sentAt} {...timer} />}
    </div>
  );
}

function Countdown({ sentAt, onResend, busy }: NonNullable<Props["timer"]>) {
  const t = useTranslations("auth");
  const [now, setNow] = useState(sentAt);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  const passed = Math.max(0, Math.floor((now - sentAt) / 1000));
  const left = Math.max(0, LIFETIME - passed);
  return (
    <div className={css.below}>
      <div>{left > 0 ? <>{t("expiresIn")} <span className={css.clock}>{`${Math.floor(left / 60)}:${String(left % 60).padStart(2, "0")}`}</span></> : t("expired")}</div>
      {/* Speech at 1 minute left and at expiry only. */}
      <div role="status" className="visually-hidden">
        {left === 0 ? t("expired") : left <= 60 ? t("oneMinute") : ""}
      </div>
      {passed < GAP ? (
        <div>{t("sendNewIn", { seconds: GAP - passed })}</div>
      ) : (
        <Button variant="quiet" busy={busy} onClick={onResend}>
          {t("sendNew")}
        </Button>
      )}
    </div>
  );
}

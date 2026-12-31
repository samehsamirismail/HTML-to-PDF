"use client";
import { normalizeAddress } from "@app/shared";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useState, type ReactNode } from "react";
import { call } from "@/client/api.ts";
import { useAction, useFailureText } from "@/client/hooks.ts";
import { pending } from "@/client/pending.ts";
import { Button, ButtonLink } from "@/components/Button/index.tsx";
import { useInBrowser } from "@/components/LocalDate/index.tsx";
import { Notice } from "@/components/Notice/index.tsx";
import css from "./auth.module.css";
import { withNext } from "./next.ts";

export type Ways = { facebook: boolean; mobile: boolean };

/** "We've kept your link", when an address from the home page is waiting. */
export function KeptLink({ signUp }: { signUp?: boolean }) {
  const t = useTranslations("auth");
  const ready = useInBrowser();
  const address = ready ? normalizeAddress(pending.get("address")) : null;
  if (!address?.ok) return null;
  return <Notice>{t(signUp ? "keptLink" : "keptLinkSignIn", { host: address.host })}</Notice>;
}

export function TermsLine({ mobile }: { mobile?: boolean }) {
  const t = useTranslations("auth");
  const links = {
    terms: (text: ReactNode) => <Link prefetch={false} href="/terms">{text}</Link>,
    privacy: (text: ReactNode) => <Link prefetch={false} href="/privacy">{text}</Link>,
  };
  return <p className="support soft">{t.rich(mobile ? "agreeMobile" : "agree", links)}</p>;
}

/** The ways to sign in besides email. A way that is switched off is left out (S-02, AUTH-05). */
export function OtherWays({ facebook, mobile, next }: Ways & { next?: string }) {
  const t = useTranslations("auth");
  const tc = useTranslations("common");
  const text = useFailureText();
  const { busy, failure, run } = useAction();
  const [leaving, setLeaving] = useState(false);
  if (!facebook && !mobile) return null;
  const start = () =>
    run(async () => {
      const { url } = await call<{ url: string }>("/api/auth/facebook", { method: "POST", body: next ? { next } : {} });
      setLeaving(true);
      location.assign(url);
    });
  return (
    <div className="stack">
      <div className={css.or}>{tc("or")}</div>
      <Notice kind="error">{failure && text(failure)}</Notice>
      <div className={css.ways}>
        {facebook && (
          <Button variant="second" busy={busy || leaving} onClick={start}>
            {busy || leaving ? t("opening") : t("facebook")}
          </Button>
        )}
        {mobile && (
          <ButtonLink variant="second" href={withNext("/mobile", next)}>
            {t("mobile")}
          </ButtonLink>
        )}
      </div>
    </div>
  );
}

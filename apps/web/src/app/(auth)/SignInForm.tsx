"use client";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { call } from "@/client/api.ts";
import { useAction, useFailureText, useForm } from "@/client/hooks.ts";
import { pending } from "@/client/pending.ts";
import { Button } from "@/components/Button/index.tsx";
import { Field, PasswordField } from "@/components/Field/index.tsx";
import { Notice } from "@/components/Notice/index.tsx";
import { TermsLine } from "./AuthParts.tsx";
import css from "./auth.module.css";
import { withNext } from "./next.ts";

type Reply = { next: "verify" | "second-factor" | "signed-in" };
const PASSWORD_MIN = 15;

export function useCredentialChecks() {
  const t = useTranslations("fields");
  return {
    email: (value: string) => (!value.trim() ? t("emailMissing") : /^\S+@\S+\.\S+$/.test(value.trim()) ? undefined : t("emailInvalid")),
    password: (value: string) => (value ? undefined : t("passwordMissing")),
    newPassword: (value: string) => (value.length < PASSWORD_MIN ? t("passwordShort") : value.length > 128 ? t("passwordLong") : undefined),
    fromServer: (code?: string) => (code === "COMMON" ? t("passwordCommon") : code === "TOO_SHORT" ? t("passwordShort") : code ? t("passwordLong") : undefined),
  };
}

/** AUTH-01 for users, and the first step for admins. */
export function SignInForm({ next, admin }: { next?: string; admin?: boolean }) {
  const t = useTranslations("auth");
  const router = useRouter();
  const text = useFailureText();
  const checks = useCredentialChecks();
  const { busy, failure, run } = useAction();
  const { form, values, field, submit } = useForm({ email: "", password: "" }, (now) => ({ email: checks.email(now.email), password: checks.password(now.password) }));
  const send = () =>
    run(async () => {
      const email = values.email.trim();
      const reply = await call<Reply>("/api/auth/sign-in", { method: "POST", body: { email, password: values.password } });
      if (reply.next === "second-factor") return router.push("/admin/code");
      if (reply.next === "signed-in") return location.assign(next ?? "/convert");
      pending.set("email", email);
      router.push(withNext("/verify", next));
    });
  return (
    <form ref={form} className="stack" noValidate onSubmit={submit(send)}>
      <Notice kind="error">{failure && text(failure)}</Notice>
      <Field {...field("email")} label={t("email")} type="email" dir="ltr" autoComplete="username" autoCapitalize="none" spellCheck={false} />
      <div>
        <PasswordField {...field("password")} label={t("password")} />
        {!admin && (
          <div className={css.under}>
            <Link prefetch={false} href="/forgot-password">
              {t("forgot")}
            </Link>
          </div>
        )}
      </div>
      <div className="row">
        <Button type="submit" busy={busy}>
          {busy ? t("signingIn") : t("signIn")}
        </Button>
      </div>
    </form>
  );
}

export function SignUpForm({ next }: { next?: string }) {
  const t = useTranslations("auth");
  const router = useRouter();
  const text = useFailureText();
  const checks = useCredentialChecks();
  const { busy, failure, run } = useAction();
  const { form, values, field, submit, showServerErrors } = useForm({ email: "", password: "" }, (now) => ({ email: checks.email(now.email), password: checks.newPassword(now.password) }));
  const send = () =>
    run(async () => {
      const email = values.email.trim();
      await call("/api/auth/sign-up", { method: "POST", body: { email, password: values.password } });
      pending.set("email", email);
      router.push(withNext("/verify", next));
    }, ({ fields }) => showServerErrors({ email: fields.email && checks.email("x"), password: checks.fromServer(fields.password) }));
  return (
    <form ref={form} className="stack" noValidate onSubmit={submit(send)}>
      <Notice kind="error">{failure && text(failure)}</Notice>
      <Field {...field("email")} label={t("email")} type="email" dir="ltr" autoComplete="username" autoCapitalize="none" spellCheck={false} />
      <PasswordField {...field("password")} label={t("password")} isNew />
      <TermsLine />
      <div className="row">
        <Button type="submit" busy={busy}>
          {busy ? t("creating") : t("signUp")}
        </Button>
      </div>
    </form>
  );
}

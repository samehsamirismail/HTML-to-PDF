"use client";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { call, type Failure } from "@/client/api.ts";
import { useAction, useFailureText, useForm } from "@/client/hooks.ts";
import { pending } from "@/client/pending.ts";
import { Button } from "@/components/Button/index.tsx";
import { CodeField } from "@/components/CodeField/index.tsx";
import { Field, MobileField, PasswordField, saudiMobile } from "@/components/Field/index.tsx";
import { useInBrowser } from "@/components/LocalDate/index.tsx";
import { Notice } from "@/components/Notice/index.tsx";
import { TermsLine } from "./AuthParts.tsx";
import { withNext } from "./next.ts";
import { useCredentialChecks } from "./SignInForm.tsx";

const CODE_FAILURES = ["CODE_WRONG", "CODE_EXPIRED", "CODE_LOCKED"];

/** Shows a wrong, old or locked code beside the code field. */
export function useCodeError() {
  const text = useFailureText();
  return (failure: Failure) => (CODE_FAILURES.includes(failure.code) ? text(failure) : undefined);
}

/** Hides most of an address or number that the user typed a moment ago. */
function mask(destination: string): string {
  if (destination.startsWith("+")) return `${destination.slice(0, 4)}*****${destination.slice(-3)}`;
  const [name = "", domain = ""] = destination.split("@");
  return `${name.slice(0, 1)}***@${domain}`;
}

type Purpose = "verify-email" | "mobile-sign-in" | "reset-password";

/** Sends another code and restarts the clock. */
export function useResend(purpose: Purpose, destination: string) {
  const [sentAt, setSentAt] = useState(() => Date.now());
  const [again, setAgain] = useState(false);
  const { busy, failure, run } = useAction();
  const onResend = () =>
    run(async () => {
      await call("/api/auth/code", { method: "POST", body: { purpose, destination } });
      setSentAt(Date.now());
      setAgain(true);
    });
  return { timer: { sentAt, onResend, busy }, failure, again };
}

/** S-03 for a new email address or a mobile number. */
export function EnterCode({ kind, next }: { kind: "email" | "mobile"; next: string }) {
  const t = useTranslations("auth");
  const ready = useInBrowser();
  if (!ready) return null;
  const destination = pending.get(kind === "email" ? "email" : "phone");
  const back = kind === "email" ? "/sign-in" : "/mobile";
  if (!destination) {
    return (
      <>
        <p>{t("nothingSent")}</p>
        <p>
          <Link prefetch={false} href={withNext(back, next)}>
            {t("startAgain")}
          </Link>
        </p>
      </>
    );
  }
  return <CodeStep kind={kind} destination={destination} back={withNext(kind === "email" ? "/sign-up" : back, next)} next={next} />;
}

function CodeStep({ kind, destination, back, next }: { kind: "email" | "mobile"; destination: string; back: string; next: string }) {
  const t = useTranslations("auth");
  const tc = useTranslations("common");
  const tf = useTranslations("fields");
  const text = useFailureText();
  const codeError = useCodeError();
  const { busy, failure, run } = useAction();
  const resend = useResend(kind === "email" ? "verify-email" : "mobile-sign-in", destination);
  const { form, values, field, submit, showServerErrors } = useForm({ code: "" }, ({ code }) => ({ code: code.length === 6 ? undefined : tf("codeInvalid") }));
  const send = () =>
    run(
      async () => {
        if (kind === "email") await call("/api/auth/verify-email", { method: "POST", body: { email: destination, code: values.code } });
        else await call("/api/auth/mobile", { method: "POST", body: { phoneNumber: destination, code: values.code } });
        pending.set(kind === "email" ? "email" : "phone", "");
        location.assign(next);
      },
      (failed) => showServerErrors({ code: codeError(failed) }),
    );
  const problem = failure ?? resend.failure;
  return (
    <form ref={form} className="stack" noValidate onSubmit={submit(send)}>
      <p>
        {t.rich("codeSent", { to: () => <bdi dir="ltr">{mask(destination)}</bdi> })}{" "}
        <Link prefetch={false} href={back}>
          {tc("change")}
        </Link>
      </p>
      <Notice kind="error">{problem && text(problem)}</Notice>
      <Notice kind="success">{resend.again && !problem && t("newSent")}</Notice>
      <CodeField {...field("code")} timer={resend.timer} />
      <div className="row">
        <Button type="submit" busy={busy}>
          {busy ? t("checking") : t("confirmCode")}
        </Button>
      </div>
    </form>
  );
}

/** AUTH-04, first step */
export function MobileForm({ next }: { next: string }) {
  const t = useTranslations("auth");
  const tf = useTranslations("fields");
  const router = useRouter();
  const text = useFailureText();
  const { busy, failure, run } = useAction();
  const { form, values, field, submit } = useForm({ phone: "" }, ({ phone }) => ({ phone: saudiMobile(phone) ? undefined : tf("phoneInvalid") }));
  const send = () =>
    run(async () => {
      const destination = saudiMobile(values.phone)!;
      await call("/api/auth/code", { method: "POST", body: { purpose: "mobile-sign-in", destination } });
      pending.set("phone", destination);
      router.push(withNext("/mobile/code", next));
    });
  return (
    <form ref={form} className="stack" noValidate onSubmit={submit(send)}>
      <Notice kind="error">{failure && (failure.code === "SERVICE_UNAVAILABLE" ? t("smsDown") : text(failure))}</Notice>
      <MobileField {...field("phone")} />
      <TermsLine mobile />
      <div className="row">
        <Button type="submit" busy={busy}>
          {busy ? t("sending") : t("sendCode")}
        </Button>
      </div>
    </form>
  );
}

/** S-04, first step. The reply is the same for every address (AUTH-09). */
export function ForgotForm() {
  const t = useTranslations("auth");
  const router = useRouter();
  const text = useFailureText();
  const checks = useCredentialChecks();
  const { busy, failure, run } = useAction();
  const { form, values, field, submit } = useForm({ email: "" }, ({ email }) => ({ email: checks.email(email) }));
  const send = () =>
    run(async () => {
      const email = values.email.trim();
      await call("/api/auth/code", { method: "POST", body: { purpose: "reset-password", destination: email } });
      pending.set("email", email);
      router.push("/reset-password");
    });
  return (
    <form ref={form} className="stack" noValidate onSubmit={submit(send)}>
      <Notice kind="error">{failure && text(failure)}</Notice>
      <Field {...field("email")} label={t("email")} type="email" dir="ltr" autoComplete="username" autoCapitalize="none" spellCheck={false} />
      <div className="row">
        <Button type="submit" busy={busy}>
          {busy ? t("sending") : t("sendCode")}
        </Button>
      </div>
    </form>
  );
}

/** S-04, second step */
export function ResetForm() {
  const ready = useInBrowser();
  const router = useRouter();
  const email = ready ? pending.get("email") : "";
  useEffect(() => {
    if (ready && !email) router.replace("/forgot-password");
  }, [ready, email, router]);
  return email ? <ResetStep email={email} /> : null;
}

function ResetStep({ email }: { email: string }) {
  const t = useTranslations("auth");
  const tf = useTranslations("fields");
  const text = useFailureText();
  const checks = useCredentialChecks();
  const codeError = useCodeError();
  const { busy, failure, run } = useAction();
  const resend = useResend("reset-password", email);
  const { form, values, field, submit, showServerErrors } = useForm({ code: "", password: "" }, ({ code, password }) => ({
    code: code.length === 6 ? undefined : tf("codeInvalid"),
    password: checks.newPassword(password),
  }));
  const send = () =>
    run(
      async () => {
        await call("/api/auth/reset-password", { method: "POST", body: { email, code: values.code, password: values.password } });
        pending.set("email", "");
        location.assign("/sign-in?changed=1");
      },
      (failed) => showServerErrors({ code: codeError(failed), password: checks.fromServer(failed.fields.password) }),
    );
  const problem = failure ?? resend.failure;
  return (
    <form ref={form} className="stack" noValidate onSubmit={submit(send)}>
      <Notice>{resend.again ? t("newSent") : t("forgotSent")}</Notice>
      <Notice kind="error">{problem && text(problem)}</Notice>
      {/* Password managers store the new password with this address. */}
      <input type="email" name="email" autoComplete="username" value={email} readOnly hidden />
      <CodeField {...field("code")} timer={resend.timer} />
      <PasswordField {...field("password")} label={t("newPassword")} isNew />
      <div className="row">
        <Button type="submit" busy={busy}>
          {busy ? t("saving") : t("savePassword")}
        </Button>
      </div>
    </form>
  );
}

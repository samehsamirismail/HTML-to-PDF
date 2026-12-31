"use client";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useCodeError } from "@/app/(auth)/CodeForms.tsx";
import { call } from "@/client/api.ts";
import { useAction, useFailureText, useForm } from "@/client/hooks.ts";
import { Button } from "@/components/Button/index.tsx";
import { CodeField } from "@/components/CodeField/index.tsx";
import { Notice } from "@/components/Notice/index.tsx";

export function AdminCodeForm() {
  const t = useTranslations("auth");
  const tf = useTranslations("fields");
  const text = useFailureText();
  const codeError = useCodeError();
  const { busy, failure, run } = useAction();
  const { form, values, field, submit, showServerErrors } = useForm({ code: "" }, ({ code }) => ({ code: code.length === 6 ? undefined : tf("codeInvalid") }));
  const send = () =>
    run(
      async () => {
        await call("/api/auth/second-factor", { method: "POST", body: { code: values.code } });
        location.assign("/admin");
      },
      (failed) => showServerErrors({ code: codeError(failed) }),
    );
  return (
    <form ref={form} className="stack" noValidate onSubmit={submit(send)}>
      <Notice kind="error">{failure && text(failure)}</Notice>
      <CodeField {...field("code")} autoFocus />
      <div className="row">
        <Button type="submit" busy={busy}>
          {busy ? t("checking") : t("confirmCode")}
        </Button>
      </div>
      <p>
        <Link prefetch={false} href="/admin/sign-in">
          {t("startAgain")}
        </Link>
      </p>
    </form>
  );
}

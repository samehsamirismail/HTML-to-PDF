"use client";
import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useId, useState, type ReactNode } from "react";
import { useCodeError } from "@/app/(auth)/CodeForms.tsx";
import { useCredentialChecks } from "@/app/(auth)/SignInForm.tsx";
import { call } from "@/client/api.ts";
import { useAction, useFailureText, useForm } from "@/client/hooks.ts";
import { Button, ButtonLink } from "@/components/Button/index.tsx";
import { CodeField } from "@/components/CodeField/index.tsx";
import { Dialog } from "@/components/Dialog/index.tsx";
import { Field, MobileField, PasswordField, saudiMobile } from "@/components/Field/index.tsx";
import { LocalDate } from "@/components/LocalDate/index.tsx";
import { Notice } from "@/components/Notice/index.tsx";
import type { AccountView, SessionView } from "@/server/services/accounts.ts";
import css from "./settings.module.css";

type MethodType = AccountView["methods"][number]["type"];

function Section({ title, children }: { title: string; children: ReactNode }) {
  const id = useId();
  return (
    <section className={css.section} aria-labelledby={id}>
      <h2 id={id}>{title}</h2>
      {children}
    </section>
  );
}

export function NameForm({ name }: { name: string }) {
  const t = useTranslations("settings");
  const tf = useTranslations("fields");
  const router = useRouter();
  const text = useFailureText();
  const { busy, failure, run } = useAction();
  const [saved, setSaved] = useState(false);
  const { form, values, field, submit } = useForm({ name }, (now) => ({ name: now.name.trim().length > 80 ? tf("nameLong") : undefined }));
  const input = field("name");
  const save = () =>
    run(async () => {
      setSaved(false);
      await call("/api/account", { method: "PATCH", body: { name: values.name.trim() } });
      setSaved(true);
      router.refresh();
    });
  return (
    <Section title={t("name")}>
      <form ref={form} className={`stack ${css.form}`} noValidate onSubmit={submit(save)}>
        <Notice kind="error">{failure && text(failure)}</Notice>
        <Notice kind="success">{saved && t("nameSaved")}</Notice>
        <Field
          {...input}
          label={t("name")}
          hint={t("nameHint")}
          dir="auto"
          autoComplete="name"
          onValue={(value) => {
            input.onValue(value);
            setSaved(false);
          }}
        />
        <Button type="submit" variant="second" busy={busy}>
          {busy ? t("saving") : t("saveName")}
        </Button>
      </form>
    </Section>
  );
}

/** AUTH-10 and AUTH-11 */
export function Methods({ account, added, error }: { account: AccountView; added: boolean; error?: string }) {
  const t = useTranslations("settings");
  const ta = useTranslations("auth");
  const router = useRouter();
  const text = useFailureText();
  const { busy, failure, run } = useAction();
  const [open, setOpen] = useState<MethodType | null>(null);
  const [notice, setNotice] = useState(added ? t("added", { method: t("facebook") }) : "");
  const linkFailed = error && (error === "access_denied" ? ta("facebookCancelled") : /linked|exists|match/.test(error) ? t("methodTaken") : ta("facebookFailed"));

  const remove = (type: MethodType) =>
    run(async () => {
      setNotice("");
      await call(`/api/account/methods/${type}`, { method: "DELETE" });
      setNotice(t("removed", { method: t(type) }));
      router.refresh();
    });
  const add = (type: MethodType) => {
    setNotice("");
    if (type !== "facebook") return setOpen(type);
    void run(async () => {
      const { url } = await call<{ url: string }>("/api/auth/facebook", { method: "POST", body: { next: "/settings" } });
      location.assign(url);
    });
  };
  const finish = (type: MethodType) => {
    setOpen(null);
    setNotice(t("added", { method: t(type) }));
    router.refresh();
  };

  return (
    <Section title={t("methods")}>
      <Notice kind="success">{notice}</Notice>
      <Notice kind="error">{failure ? text(failure) : !notice && linkFailed}</Notice>
      <ul className={css.list}>
        {account.methods.map(({ type, label }) => (
          <li key={type} className={css.line}>
            <div>
              <div className="strong">{t(type)}</div>
              <div className="support soft">{label ? <bdi dir="ltr">{label}</bdi> : t("connected")}</div>
            </div>
            {account.methods.length > 1 ? (
              <Button variant="second" busy={busy} onClick={() => void remove(type)}>
                {t("removeMethod", { method: t(type).toLowerCase() })}
              </Button>
            ) : (
              <span className="support soft">{t("only")}</span>
            )}
          </li>
        ))}
        {account.canAdd.map((type) => (
          <li key={type}>
            <div className={css.line}>
              <span className="strong">{t(type)}</span>
              {open !== type && (
                <Button variant="second" busy={busy} onClick={() => add(type)}>
                  {t("addMethod", { method: t(type).toLowerCase() })}
                </Button>
              )}
            </div>
            {open === type && <AddMethod type={type as "email" | "mobile"} onDone={() => finish(type)} />}
          </li>
        ))}
      </ul>
    </Section>
  );
}

function AddMethod({ type, onDone }: { type: "email" | "mobile"; onDone: () => void }) {
  const t = useTranslations("settings");
  const ta = useTranslations("auth");
  const tf = useTranslations("fields");
  const text = useFailureText();
  const checks = useCredentialChecks();
  const { busy, failure, run } = useAction();
  const [sentTo, setSentTo] = useState("");
  const { form, values, field, submit } = useForm({ destination: "" }, ({ destination }) => ({
    destination: type === "email" ? checks.email(destination) : saudiMobile(destination) ? undefined : tf("phoneInvalid"),
  }));
  if (sentTo) return <ConfirmMethod type={type} destination={sentTo} onDone={onDone} />;
  const send = () =>
    run(async () => {
      const destination = type === "email" ? values.destination.trim() : saudiMobile(values.destination)!;
      await call("/api/account/methods", { method: "POST", body: { type, destination } });
      setSentTo(destination);
    });
  return (
    <form ref={form} className="stack" noValidate onSubmit={submit(send)}>
      <Notice kind="error">{failure && text(failure)}</Notice>
      {type === "email" ? (
        <Field {...field("destination")} autoFocus label={ta("email")} type="email" dir="ltr" autoComplete="email" autoCapitalize="none" spellCheck={false} />
      ) : (
        <MobileField {...field("destination")} autoFocus />
      )}
      <Button type="submit" variant="second" busy={busy}>
        {busy ? ta("sending") : t("sendCode")}
      </Button>
    </form>
  );
}

function ConfirmMethod({ type, destination, onDone }: { type: "email" | "mobile"; destination: string; onDone: () => void }) {
  const t = useTranslations("settings");
  const ta = useTranslations("auth");
  const tf = useTranslations("fields");
  const text = useFailureText();
  const checks = useCredentialChecks();
  const codeError = useCodeError();
  const confirm = useAction();
  const resend = useAction();
  const [sentAt, setSentAt] = useState(() => Date.now());
  const { form, values, field, submit, showServerErrors } = useForm({ code: "", password: "" }, ({ code, password }) => ({
    code: code.length === 6 ? undefined : tf("codeInvalid"),
    password: type === "email" ? checks.newPassword(password) : undefined,
  }));
  const send = () =>
    confirm.run(
      async () => {
        await call("/api/account/methods", { method: "PUT", body: { type, destination, code: values.code, ...(type === "email" && { password: values.password }) } });
        onDone();
      },
      (failed) => showServerErrors({ code: codeError(failed), password: checks.fromServer(failed.fields.password) }),
    );
  const again = () =>
    void resend.run(async () => {
      await call("/api/account/methods", { method: "POST", body: { type, destination } });
      setSentAt(Date.now());
    });
  const failure = confirm.failure ?? resend.failure;
  return (
    <form ref={form} className="stack" noValidate onSubmit={submit(send)}>
      <Notice>{t.rich("codeSent", { destination: () => <bdi dir="ltr">{destination}</bdi> })}</Notice>
      <Notice kind="error">{failure && (failure.code === "METHOD_TAKEN" ? t("methodTaken") : text(failure))}</Notice>
      <CodeField {...field("code")} autoFocus timer={{ sentAt, busy: resend.busy, onResend: again }} />
      {type === "email" && (
        <>
          <p>{t("chooseEmailPassword")}</p>
          <PasswordField {...field("password")} label={t("password")} isNew />
        </>
      )}
      <Button type="submit" variant="second" busy={confirm.busy}>
        {confirm.busy ? ta("checking") : t("confirm")}
      </Button>
    </form>
  );
}

export function PasswordForm() {
  const t = useTranslations("settings");
  const ta = useTranslations("auth");
  const tf = useTranslations("fields");
  const router = useRouter();
  const text = useFailureText();
  const checks = useCredentialChecks();
  const { busy, failure, run } = useAction();
  const [saved, setSaved] = useState(false);
  const { form, values, field, submit, showServerErrors, reset } = useForm({ current: "", password: "" }, ({ current, password }) => ({ current: checks.password(current), password: checks.newPassword(password) }));
  const save = () =>
    run(
      async () => {
        setSaved(false);
        await call("/api/account/password", { method: "POST", body: values });
        reset();
        setSaved(true);
        router.refresh();
      },
      ({ fields }) => showServerErrors({ current: fields.current && tf("passwordWrong"), password: checks.fromServer(fields.password) }),
    );
  return (
    <Section title={t("password")}>
      <form ref={form} className={`stack ${css.form}`} noValidate onSubmit={submit(save)}>
        <Notice kind="error">{failure && text(failure)}</Notice>
        <Notice kind="success">{saved && t("passwordChanged")}</Notice>
        <PasswordField {...field("current")} label={t("current")} />
        <PasswordField {...field("password")} label={ta("newPassword")} isNew />
        <Button type="submit" variant="second" busy={busy}>
          {busy ? t("saving") : t("changePassword")}
        </Button>
      </form>
    </Section>
  );
}

/** AUTH-13 */
export function Devices({ sessions }: { sessions: SessionView[] }) {
  const t = useTranslations("settings");
  const tn = useTranslations("nav");
  const router = useRouter();
  const text = useFailureText();
  const { busy, failure, run } = useAction();
  const [notice, setNotice] = useState("");
  const end = (session: SessionView) =>
    run(async () => {
      setNotice("");
      await call(`/api/account/sessions/${session.id}`, { method: "DELETE" });
      if (session.current) return location.assign("/");
      setNotice(t("signedOut"));
      router.refresh();
    });
  const endAll = () =>
    run(async () => {
      await call("/api/account/sessions", { method: "DELETE" });
      location.assign("/");
    });
  return (
    <Section title={t("devices")}>
      <Notice kind="success">{notice}</Notice>
      <Notice kind="error">{failure && text(failure)}</Notice>
      <ul className={css.list}>
        {sessions.map((session) => {
          const device = session.device || t("unknownDevice");
          return (
            <li key={session.id} className={css.line}>
              <div>
                <div className="strong">{device}</div>
                <div className="support soft">{session.current ? t("thisDevice") : t.rich("lastUsed", { date: () => <LocalDate iso={session.lastUsedAt} time /> })}</div>
              </div>
              <Button variant="second" busy={busy} aria-label={t("signOutDevice", { device: session.current ? t("thisDevice") : device })} onClick={() => void end(session)}>
                {tn("signOut")}
              </Button>
            </li>
          );
        })}
      </ul>
      <Button variant="second" busy={busy} onClick={endAll}>
        {t("signOutAll")}
      </Button>
    </Section>
  );
}

/** AUTH-12. Someone who signed in a while ago signs in again first, then comes back to the dialog. */
export function DeleteAccount({ fresh, asked }: { fresh: boolean; asked: boolean }) {
  const t = useTranslations("settings");
  const text = useFailureText();
  const { busy, failure, run } = useAction();
  const [open, setOpen] = useState(asked && fresh);
  const again = `/sign-in?fresh=1&next=${encodeURIComponent("/settings?delete=1")}`;
  const remove = () =>
    run(
      async () => {
        await call("/api/account", { method: "DELETE" });
        location.assign("/sign-in?deleted=1");
      },
      (failed) => {
        if (failed.code !== "SIGN_IN_AGAIN") return false;
        location.assign(again);
        return true;
      },
    );
  return (
    <Section title={t("delete")}>
      <p>{t("deleteText")}</p>
      {fresh ? (
        <Button variant="second" onClick={() => setOpen(true)}>
          {t("delete")}
        </Button>
      ) : (
        <ButtonLink variant="second" href={again}>
          {t("delete")}
        </ButtonLink>
      )}
      <Dialog open={open} title={t("deleteTitle")} keep={t("keepAccount")} confirm={t("delete")} busyLabel={t("deleting")} busy={busy} onClose={() => setOpen(false)} onConfirm={remove}>
        <Notice kind="error">{failure && text(failure)}</Notice>
        <p>{t("deleteDialog")}</p>
      </Dialog>
    </Section>
  );
}

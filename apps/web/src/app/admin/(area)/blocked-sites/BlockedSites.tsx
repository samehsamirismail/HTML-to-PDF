"use client";
import { normalizeAddress } from "@app/shared";
import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { call } from "@/client/api.ts";
import { useAction, useFailureText, useForm } from "@/client/hooks.ts";
import { AdminTable } from "@/components/AdminTable/index.tsx";
import { Button } from "@/components/Button/index.tsx";
import { Field } from "@/components/Field/index.tsx";
import { LocalDate } from "@/components/LocalDate/index.tsx";
import { Notice } from "@/components/Notice/index.tsx";
import type { BlockedSite } from "@/server/services/admin.ts";
import css from "../admin.module.css";

export function BlockedSites({ sites }: { sites: BlockedSite[] }) {
  const t = useTranslations("admin");
  const tf = useTranslations("fields");
  const router = useRouter();
  const text = useFailureText();
  const { busy, failure, run } = useAction();
  const [notice, setNotice] = useState("");
  const first = useMemo(() => ({ items: sites, nextCursor: null }), [sites]);
  const { form, values, field, submit, showServerErrors, reset } = useForm({ domain: "", reason: "" }, ({ domain, reason }) => ({
    domain: normalizeAddress(domain).ok ? undefined : tf("domainInvalid"),
    reason: reason.trim() ? undefined : tf("reasonMissing"),
  }));
  const add = () =>
    run(
      async () => {
        setNotice("");
        await call("/api/admin/blocked-sites", { method: "POST", body: values });
        reset();
        setNotice(t("blocked"));
        router.refresh();
      },
      ({ fields }) => showServerErrors({ domain: fields.domain && tf(fields.domain === "TAKEN" ? "domainTaken" : "domainInvalid"), reason: fields.reason && tf("reasonMissing") }),
    );
  const remove = (site: BlockedSite) =>
    run(async () => {
      setNotice("");
      await call(`/api/admin/blocked-sites/${site.id}`, { method: "DELETE" });
      setNotice(t("unblocked"));
      router.refresh();
    });
  return (
    <>
      <Notice kind="success">{notice}</Notice>
      <Notice kind="error">{failure && text(failure)}</Notice>
      <form ref={form} className={css.form} noValidate onSubmit={submit(add)}>
        <Field {...field("domain")} label={t("site")} hint={t("siteHint")} dir="ltr" maxLength={253} autoCapitalize="none" spellCheck={false} />
        <Field {...field("reason")} label={t("blockReason")} dir="auto" maxLength={300} />
        <div className="row">
          <Button type="submit" busy={busy}>
            {busy ? t("blocking") : t("block")}
          </Button>
        </div>
      </form>
      <AdminTable
        name={t("blockedSites")}
        first={first}
        keyOf={(site) => site.id}
        columns={[
          { title: t("site"), cell: (site) => <bdi dir="ltr">{site.domain}</bdi> },
          { title: t("blockReason"), cell: (site) => <span dir="auto">{site.reason}</span> },
          { title: t("date"), cell: (site) => <LocalDate iso={site.createdAt} /> },
          {
            title: t("action"),
            cell: (site) => (
              <Button variant="second" busy={busy} aria-label={t("unblock", { domain: site.domain })} onClick={() => void remove(site)}>
                {t("unblockShort")}
              </Button>
            ),
          },
        ]}
      />
    </>
  );
}

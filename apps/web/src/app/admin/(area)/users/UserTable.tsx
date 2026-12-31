"use client";
import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { call } from "@/client/api.ts";
import { useAction, useFailureText } from "@/client/hooks.ts";
import { AdminTable } from "@/components/AdminTable/index.tsx";
import { Button } from "@/components/Button/index.tsx";
import { Dialog } from "@/components/Dialog/index.tsx";
import { LocalDate } from "@/components/LocalDate/index.tsx";
import { Notice } from "@/components/Notice/index.tsx";
import type { AdminUser } from "@/server/services/admin.ts";

export function UserTable({ first }: { first: { items: AdminUser[]; nextCursor: string | null } }) {
  const t = useTranslations("admin");
  const router = useRouter();
  const text = useFailureText();
  const { busy, failure, run } = useAction();
  const [target, setTarget] = useState<AdminUser | null>(null);
  const [notice, setNotice] = useState("");
  const change = (user: AdminUser, action: "suspend" | "restore") =>
    run(async () => {
      setNotice("");
      await call(`/api/admin/users/${user.id}/${action}`, { method: "POST", body: {} });
      setTarget(null);
      setNotice(t(action === "suspend" ? "suspendedNotice" : "restoredNotice"));
      router.refresh();
    });
  const status = (user: AdminUser) => (user.status === "suspended" ? t("suspended") : t("active"));
  return (
    <>
      <Notice kind="success">{notice}</Notice>
      <Notice kind="error">{failure && !target && text(failure)}</Notice>
      <AdminTable
        name={t("users")}
        first={first}
        more="/api/admin/users"
        keyOf={(user) => user.id}
        columns={[
          {
            title: t("contact"),
            cell: (user) => (
              <>
                <bdi dir="ltr">{user.contact}</bdi>
                {user.admin && ` (${user.self ? t("you") : t("admin")})`}
              </>
            ),
          },
          { title: t("status"), cell: status },
          { title: t("signedUp"), cell: (user) => <LocalDate iso={user.createdAt} /> },
          { title: t("conversions"), numeric: true, cell: (user) => user.conversions },
          {
            title: t("action"),
            cell: (user) =>
              user.admin ? null : user.status === "suspended" ? (
                <Button variant="second" busy={busy} aria-label={t("restoreUser", { contact: user.contact })} onClick={() => void change(user, "restore")}>
                  {t("restore")}
                </Button>
              ) : (
                <Button variant="second" aria-label={t("suspendUser", { contact: user.contact })} onClick={() => setTarget(user)}>
                  {t("suspend")}
                </Button>
              ),
          },
        ]}
      />
      <Dialog open={target !== null} title={t("suspendTitle")} keep={t("goBack")} confirm={t("suspendButton")} busyLabel={t("suspending")} busy={busy} onClose={() => setTarget(null)} onConfirm={() => void change(target!, "suspend")}>
        <Notice kind="error">{failure && text(failure)}</Notice>
        <p>{t("suspendText")}</p>
      </Dialog>
    </>
  );
}

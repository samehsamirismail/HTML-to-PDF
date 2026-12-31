"use client";
import { useTranslations } from "next-intl";
import { AdminTable } from "@/components/AdminTable/index.tsx";
import { LocalDate } from "@/components/LocalDate/index.tsx";
import type { Activity } from "@/server/services/admin.ts";

type Known = "suspend_user" | "restore_user" | "block_site" | "unblock_site" | "create_admin" | "reset_second_factor";

export function ActivityTable({ first }: { first: { items: Activity[]; nextCursor: string | null } }) {
  const t = useTranslations("admin");
  return (
    <AdminTable
      name={t("activity")}
      first={first}
      more="/api/admin/activity"
      keyOf={(row) => row.id}
      columns={[
        { title: t("who"), cell: (row) => (row.actorId === "operator" ? t("bySystem") : <code>{row.actorId}</code>) },
        { title: t("what"), cell: (row) => (t.has(`actions.${row.action as Known}`) ? t(`actions.${row.action as Known}`) : row.action) },
        { title: t("target"), cell: (row) => row.targetId && <code>{row.targetId}</code> },
        { title: t("result"), cell: (row) => (row.result === "done" ? t("done") : row.result) },
        { title: t("when"), cell: (row) => <LocalDate iso={row.createdAt} time /> },
      ]}
    />
  );
}

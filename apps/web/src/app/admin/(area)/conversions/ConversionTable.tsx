"use client";
import { useTranslations } from "next-intl";
import { AdminTable } from "@/components/AdminTable/index.tsx";
import { LocalDate } from "@/components/LocalDate/index.tsx";
import { StatusLabel } from "@/components/StatusLabel/index.tsx";
import type { AdminConversion } from "@/server/services/admin.ts";

export function ConversionTable({ first, more }: { first: { items: AdminConversion[]; nextCursor: string | null }; more: string }) {
  const t = useTranslations("admin");
  return (
    <AdminTable
      name={t("conversions")}
      first={first}
      more={more}
      keyOf={(row) => row.id}
      columns={[
        { title: t("conversionId"), cell: (row) => <code>{row.id}</code> },
        { title: t("userId"), cell: (row) => <code>{row.userId}</code> },
        { title: t("domain"), cell: (row) => <bdi dir="ltr">{row.domain}</bdi> },
        { title: t("status"), cell: (row) => <StatusLabel status={row.status} /> },
        { title: t("errorCode"), cell: (row) => row.errorCode && <code>{row.errorCode}</code> },
        { title: t("time"), numeric: true, cell: (row) => row.seconds !== null && t("seconds", { count: Math.round(row.seconds) }) },
        { title: t("date"), cell: (row) => <LocalDate iso={row.createdAt} time /> },
      ]}
    />
  );
}

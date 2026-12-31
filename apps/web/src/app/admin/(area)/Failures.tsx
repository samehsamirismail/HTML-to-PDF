"use client";
import { useTranslations } from "next-intl";
import { AdminTable } from "@/components/AdminTable/index.tsx";
import type { Overview } from "@/server/services/admin.ts";
import css from "./admin.module.css";

const percent = new Intl.NumberFormat("en", { style: "percent", maximumFractionDigits: 0 });

export function Failures({ rows }: { rows: Overview["failures"] }) {
  const t = useTranslations("admin");
  return (
    <AdminTable
      name={t("failures")}
      first={{ items: rows, nextCursor: null }}
      keyOf={(row) => row.code}
      columns={[
        { title: t("reason"), cell: (row) => <code>{row.code}</code> },
        { title: t("count"), numeric: true, cell: (row) => row.count },
        {
          title: t("share"),
          cell: (row) => (
            <div className={css.share}>
              <span>{percent.format(row.share)}</span>
              {/* Drawn as SVG, because the content security policy refuses inline styles. */}
              <svg className={css.bar} width="100%" aria-hidden="true">
                <rect width={`${row.share * 100}%`} height="100%" />
              </svg>
            </div>
          ),
        },
      ]}
    />
  );
}

import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { PageHeading } from "@/components/PageHeading/index.tsx";
import { adminPage, one, type SearchParams } from "@/server/page.ts";
import { overview, periodSchema } from "@/server/services/admin.ts";
import { Failures } from "./Failures.tsx";
import { QuerySelect } from "./QuerySelect.tsx";
import css from "./admin.module.css";

export const generateMetadata = async (): Promise<Metadata> => ({ title: (await getTranslations("admin"))("overview") });

/** S-09 */
export default async function Overview({ searchParams }: { searchParams: SearchParams }) {
  await adminPage();
  const t = await getTranslations("admin");
  const read = periodSchema.safeParse({ period: one((await searchParams).period) });
  const period = read.success ? read.data.period : "24h";
  const numbers = await overview(period);
  const count = new Intl.NumberFormat("en");
  const lines: [string, string][] = [
    [t("users"), count.format(numbers.users)],
    [t("newUsers"), count.format(numbers.newUsers)],
    [t("conversions"), count.format(numbers.conversions)],
    [t("waiting"), count.format(numbers.waiting)],
    [t("successRate"), numbers.successRate === null ? t("none") : new Intl.NumberFormat("en", { style: "percent", maximumFractionDigits: 1 }).format(numbers.successRate)],
    [t("averageTime"), numbers.averageSeconds === null ? t("none") : t("seconds", { count: Math.round(numbers.averageSeconds) })],
  ];
  return (
    <>
      <PageHeading>{t("overview")}</PageHeading>
      <div className={css.filters}>
        <QuerySelect name="period" label={t("period")} value={period} options={(["24h", "7d", "30d"] as const).map((key) => [key, t(key)])} />
      </div>
      <dl className={css.numbers}>
        {lines.map(([label, value]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
      <h2>{t("failures")}</h2>
      {numbers.failures.length ? <Failures rows={numbers.failures} /> : <p>{t("empty")}</p>}
    </>
  );
}

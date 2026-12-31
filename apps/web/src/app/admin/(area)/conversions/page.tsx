import { CONVERSION_STATES, PAGE_ERRORS } from "@app/shared";
import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { PageHeading } from "@/components/PageHeading/index.tsx";
import { adminPage, one, type SearchParams } from "@/server/page.ts";
import { conversionQuerySchema, listConversions } from "@/server/services/admin.ts";
import css from "../admin.module.css";
import { QuerySelect } from "../QuerySelect.tsx";
import { ConversionTable } from "./ConversionTable.tsx";

export const generateMetadata = async (): Promise<Metadata> => ({ title: (await getTranslations("admin"))("conversions") });

/** S-11 */
export default async function Conversions({ searchParams }: { searchParams: SearchParams }) {
  await adminPage();
  const [t, ts, given] = await Promise.all([getTranslations("admin"), getTranslations("status"), searchParams]);
  const read = conversionQuerySchema.omit({ cursor: true }).safeParse({ status: one(given.status), errorCode: one(given.errorCode) });
  const query = read.success ? read.data : {};
  const search = new URLSearchParams({ ...(query.status && { status: query.status }), ...(query.errorCode && { errorCode: query.errorCode }) });
  return (
    <>
      <PageHeading>{t("conversions")}</PageHeading>
      <p>{t("privacy")}</p>
      <div className={css.filters}>
        <QuerySelect name="status" label={t("status")} value={query.status ?? ""} options={[["", t("all")], ...CONVERSION_STATES.map((state): [string, string] => [state, ts(state)])]} />
        <QuerySelect name="errorCode" label={t("errorCode")} value={query.errorCode ?? ""} options={[["", t("all")], ...PAGE_ERRORS.map((code): [string, string] => [code, code])]} />
      </div>
      <ConversionTable first={await listConversions(query)} more={`/api/admin/conversions${search.size ? `?${search}` : ""}`} />
    </>
  );
}

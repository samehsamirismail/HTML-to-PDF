import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { ButtonLink } from "@/components/Button/index.tsx";
import { PageHeading } from "@/components/PageHeading/index.tsx";
import { env } from "@/server/env.ts";
import { one, userPage, type SearchParams } from "@/server/page.ts";
import { listConversions, listQuerySchema } from "@/server/services/conversions.ts";
import css from "./files.module.css";
import { FileList } from "./FileList.tsx";

export const generateMetadata = async (): Promise<Metadata> => ({ title: (await getTranslations("files"))("title") });

/** S-07. The search and filters live in the page address, so Back works. */
export default async function Files({ searchParams }: { searchParams: SearchParams }) {
  const { user } = await userPage("/files");
  const t = await getTranslations("files");
  const given = await searchParams;
  const read = listQuerySchema.omit({ cursor: true }).safeParse({ search: one(given.search), format: one(given.format), status: one(given.status) });
  const query = read.success ? read.data : {};
  const list = await listConversions(user.id, query);
  return (
    <div className="wrap column">
      <div className={`row row--between ${css.top}`}>
        <PageHeading>{t("title")}</PageHeading>
        <ButtonLink href="/convert">{t("convert")}</ButtonLink>
      </div>
      <FileList list={list} query={query} days={env().FILE_RETENTION_DAYS} />
    </div>
  );
}

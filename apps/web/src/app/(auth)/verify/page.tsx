import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { PageHeading } from "@/components/PageHeading/index.tsx";
import { one, type SearchParams } from "@/server/page.ts";
import { safeNext } from "@/server/services/sign-in.ts";
import { EnterCode } from "../CodeForms.tsx";

export const generateMetadata = async (): Promise<Metadata> => ({ title: (await getTranslations("auth"))("codeTitle") });

/** S-03 for an email address */
export default async function Verify({ searchParams }: { searchParams: SearchParams }) {
  const t = await getTranslations("auth");
  const next = safeNext(one((await searchParams).next));
  return (
    <div className="wrap column column--form stack">
      <PageHeading>{t("codeTitle")}</PageHeading>
      <EnterCode kind="email" next={next} />
    </div>
  );
}

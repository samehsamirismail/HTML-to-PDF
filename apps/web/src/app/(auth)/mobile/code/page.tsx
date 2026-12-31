import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";
import { PageHeading } from "@/components/PageHeading/index.tsx";
import { env } from "@/server/env.ts";
import { one, type SearchParams } from "@/server/page.ts";
import { safeNext } from "@/server/services/sign-in.ts";
import { EnterCode } from "../../CodeForms.tsx";

export const generateMetadata = async (): Promise<Metadata> => ({ title: (await getTranslations("auth"))("codeTitle") });

/** S-03 for a mobile number */
export default async function MobileCode({ searchParams }: { searchParams: SearchParams }) {
  const t = await getTranslations("auth");
  if (!env().MOBILE_SIGN_IN_ENABLED) notFound();
  const next = safeNext(one((await searchParams).next));
  return (
    <div className="wrap column column--form stack">
      <PageHeading>{t("codeTitle")}</PageHeading>
      <EnterCode kind="mobile" next={next} />
    </div>
  );
}

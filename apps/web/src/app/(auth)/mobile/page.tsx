import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PageHeading } from "@/components/PageHeading/index.tsx";
import { env } from "@/server/env.ts";
import { one, type SearchParams } from "@/server/page.ts";
import { safeNext } from "@/server/services/sign-in.ts";
import { MobileForm } from "../CodeForms.tsx";
import { withNext } from "../next.ts";

export const generateMetadata = async (): Promise<Metadata> => ({ title: (await getTranslations("auth"))("mobileTitle") });

/** AUTH-04 */
export default async function Mobile({ searchParams }: { searchParams: SearchParams }) {
  const t = await getTranslations("auth");
  if (!env().MOBILE_SIGN_IN_ENABLED) notFound();
  const next = safeNext(one((await searchParams).next));
  return (
    <div className="wrap column column--form stack">
      <PageHeading>{t("mobileTitle")}</PageHeading>
      <MobileForm next={next} />
      <p>
        <Link prefetch={false} href={withNext("/sign-in", next)}>
          {t("email2")}
        </Link>
      </p>
    </div>
  );
}

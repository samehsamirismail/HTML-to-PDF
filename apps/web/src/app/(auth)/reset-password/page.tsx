import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { PageHeading } from "@/components/PageHeading/index.tsx";
import { ResetForm } from "../CodeForms.tsx";

export const generateMetadata = async (): Promise<Metadata> => ({ title: (await getTranslations("auth"))("resetTitle") });

/** S-04, second step */
export default async function Reset() {
  const t = await getTranslations("auth");
  return (
    <div className="wrap column column--form stack">
      <PageHeading>{t("resetTitle")}</PageHeading>
      <ResetForm />
    </div>
  );
}

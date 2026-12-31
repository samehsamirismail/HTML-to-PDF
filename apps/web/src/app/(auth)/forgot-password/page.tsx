import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { PageHeading } from "@/components/PageHeading/index.tsx";
import { ForgotForm } from "../CodeForms.tsx";

export const generateMetadata = async (): Promise<Metadata> => ({ title: (await getTranslations("auth"))("forgotTitle") });

/** S-04, first step */
export default async function Forgot() {
  const t = await getTranslations("auth");
  return (
    <div className="wrap column column--form stack">
      <PageHeading>{t("forgotTitle")}</PageHeading>
      <p>{t("forgotText")}</p>
      <ForgotForm />
    </div>
  );
}

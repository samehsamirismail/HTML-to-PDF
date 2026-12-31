import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { redirect } from "next/navigation";
import { PageHeading } from "@/components/PageHeading/index.tsx";
import { viewerOfPage } from "@/server/page.ts";
import { AdminCodeForm } from "./AdminCodeForm.tsx";

export const generateMetadata = async (): Promise<Metadata> => ({ title: (await getTranslations("auth"))("codeTitle") });

export default async function AdminCode() {
  if (await viewerOfPage()) redirect("/admin");
  const t = await getTranslations("auth");
  return (
    <div className="wrap column column--form stack">
      <PageHeading>{t("codeTitle")}</PageHeading>
      <p>{t("adminCodeText")}</p>
      <AdminCodeForm />
    </div>
  );
}

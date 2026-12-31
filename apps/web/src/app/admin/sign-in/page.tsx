import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { notFound, redirect } from "next/navigation";
import { PageHeading } from "@/components/PageHeading/index.tsx";
import { viewerOfPage } from "@/server/page.ts";
import { SignInForm } from "@/app/(auth)/SignInForm.tsx";

export const generateMetadata = async (): Promise<Metadata> => ({ title: (await getTranslations("auth"))("adminTitle") });

export default async function AdminSignIn() {
  const viewer = await viewerOfPage();
  if (viewer?.user.role === "admin") redirect("/admin");
  if (viewer) notFound();
  const t = await getTranslations("auth");
  return (
    <div className="wrap column column--form stack">
      <PageHeading>{t("adminTitle")}</PageHeading>
      <SignInForm admin next="/admin" />
    </div>
  );
}

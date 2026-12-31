import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { PageHeading } from "@/components/PageHeading/index.tsx";
import { adminPage } from "@/server/page.ts";
import { listBlockedSites } from "@/server/services/admin.ts";
import { BlockedSites } from "./BlockedSites.tsx";

export const generateMetadata = async (): Promise<Metadata> => ({ title: (await getTranslations("admin"))("blockedSites") });

/** S-12 */
export default async function BlockedSitesPage() {
  await adminPage();
  const t = await getTranslations("admin");
  return (
    <>
      <PageHeading>{t("blockedSites")}</PageHeading>
      <BlockedSites sites={await listBlockedSites()} />
    </>
  );
}

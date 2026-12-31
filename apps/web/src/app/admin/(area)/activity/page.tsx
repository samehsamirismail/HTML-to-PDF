import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { PageHeading } from "@/components/PageHeading/index.tsx";
import { adminPage } from "@/server/page.ts";
import { listActivity } from "@/server/services/admin.ts";
import { ActivityTable } from "./ActivityTable.tsx";

export const generateMetadata = async (): Promise<Metadata> => ({ title: (await getTranslations("admin"))("activity") });

/** S-12, second part. Nothing here can be edited or deleted (ADM-05). */
export default async function ActivityLog() {
  await adminPage();
  const t = await getTranslations("admin");
  return (
    <>
      <PageHeading>{t("activity")}</PageHeading>
      <ActivityTable first={await listActivity()} />
    </>
  );
}

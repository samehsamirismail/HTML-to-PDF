import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { PageHeading } from "@/components/PageHeading/index.tsx";
import { adminPage } from "@/server/page.ts";
import { listUsers } from "@/server/services/admin.ts";
import { UserTable } from "./UserTable.tsx";

export const generateMetadata = async (): Promise<Metadata> => ({ title: (await getTranslations("admin"))("users") });

/** S-10 */
export default async function Users() {
  const viewer = await adminPage();
  const t = await getTranslations("admin");
  return (
    <>
      <PageHeading>{t("users")}</PageHeading>
      <UserTable first={await listUsers(viewer)} />
    </>
  );
}

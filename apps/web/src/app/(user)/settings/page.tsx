import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { PageHeading } from "@/components/PageHeading/index.tsx";
import { one, userPage, type SearchParams } from "@/server/page.ts";
import { getAccount, listSessions } from "@/server/services/accounts.ts";
import { DeleteAccount, Devices, Methods, NameForm, PasswordForm } from "./Settings.tsx";

export const generateMetadata = async (): Promise<Metadata> => ({ title: (await getTranslations("settings"))("title") });

/** S-08. Each section saves by itself. */
export default async function Settings({ searchParams }: { searchParams: SearchParams }) {
  const query = await searchParams;
  const viewer = await userPage("/settings");
  const [t, account, sessions] = await Promise.all([getTranslations("settings"), getAccount(viewer), listSessions(viewer)]);
  return (
    <div className="wrap column">
      <PageHeading>{t("title")}</PageHeading>
      <NameForm name={account.name} />
      <Methods account={account} added={one(query.added) === "facebook" && !one(query.error)} error={one(query.error)} />
      {account.methods.some((method) => method.type === "email") && <PasswordForm />}
      <Devices sessions={sessions} />
      <DeleteAccount fresh={account.fresh} asked={one(query.delete) !== undefined} />
    </div>
  );
}

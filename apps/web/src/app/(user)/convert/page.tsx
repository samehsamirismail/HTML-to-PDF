import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { env } from "@/server/env.ts";
import { one, orNotFound, userPage, type SearchParams } from "@/server/page.ts";
import { needsRightsConfirmation } from "@/server/services/accounts.ts";
import { getConversion, getQuota } from "@/server/services/conversions.ts";
import { uuidParam } from "@/server/route.ts";
import { ConvertScreen } from "./ConvertScreen.tsx";

export const generateMetadata = async (): Promise<Metadata> => ({ title: (await getTranslations("nav"))("convert") });

/** S-05. "?from=" starts with the address and options of an earlier conversion (FIL-03). */
export default async function Convert({ searchParams }: { searchParams: SearchParams }) {
  const query = await searchParams;
  const from = one(query.from);
  const { user } = await userPage(from ? `/convert?from=${encodeURIComponent(from)}` : "/convert");
  const [quota, needsRights, earlier] = await Promise.all([
    getQuota(user.id),
    needsRightsConfirmation(user.id),
    from ? orNotFound((async () => getConversion(user.id, uuidParam(from)))()) : null,
  ]);
  const start = earlier && {
    address: earlier.address,
    pages: earlier.pages,
    formats: earlier.formats,
    options: { ...earlier.options, ...(one(query.layout) === "original" && { layout: "original" as const }) },
  };
  return <ConvertScreen key={from} quota={quota} needsRights={needsRights} maxPages={env().MAX_PAGES} start={start} openOptions={one(query.options) !== undefined} />;
}

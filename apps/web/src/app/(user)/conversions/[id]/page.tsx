import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { orNotFound, userPage } from "@/server/page.ts";
import { uuidParam } from "@/server/route.ts";
import { getConversion } from "@/server/services/conversions.ts";
import { ConversionScreen } from "./ConversionScreen.tsx";

export const generateMetadata = async (): Promise<Metadata> => ({ title: (await getTranslations("nav"))("convert") });

/** S-06: one address for the whole life of a conversion. */
export default async function Conversion({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { user } = await userPage(`/conversions/${encodeURIComponent(id)}`);
  const conversion = await orNotFound((async () => getConversion(user.id, uuidParam(id)))());
  return <ConversionScreen initial={conversion} />;
}

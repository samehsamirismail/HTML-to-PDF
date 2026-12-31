import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { ButtonLink } from "@/components/Button/index.tsx";
import { PageHeading } from "@/components/PageHeading/index.tsx";

export const generateMetadata = async (): Promise<Metadata> => ({ title: (await getTranslations("missing"))("notFound") });

/** S-14. A record of another user gets this same answer (PRD section 9). */
export default async function NotFound() {
  const t = await getTranslations("missing");
  return (
    <div className="wrap column stack">
      <PageHeading>{t("notFound")}</PageHeading>
      <p>{t("notFoundText")}</p>
      <div className="row">
        <ButtonLink href="/">{t("home")}</ButtonLink>
      </div>
    </div>
  );
}

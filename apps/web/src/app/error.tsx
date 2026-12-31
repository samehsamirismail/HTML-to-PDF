"use client";
import { useTranslations } from "next-intl";
import { Button } from "@/components/Button/index.tsx";
import { PageHeading } from "@/components/PageHeading/index.tsx";

/** S-14, general error. It shows no details (SEC-11). */
export default function ErrorScreen({ reset }: { reset: () => void }) {
  const t = useTranslations("missing");
  const tc = useTranslations("common");
  return (
    <div className="wrap column stack">
      <title>{t("error")}</title>
      <PageHeading>{t("error")}</PageHeading>
      <p>{t("errorText")}</p>
      <div className="row">
        <Button onClick={reset}>{tc("tryAgain")}</Button>
      </div>
    </div>
  );
}

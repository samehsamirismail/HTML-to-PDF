"use client";
import { useTranslations } from "next-intl";
import { Button } from "@/components/Button/index.tsx";
import { Notice } from "@/components/Notice/index.tsx";
import { PageHeading } from "@/components/PageHeading/index.tsx";

export default function FilesError({ reset }: { reset: () => void }) {
  const t = useTranslations();
  return (
    <div className="wrap column stack">
      <PageHeading>{t("files.title")}</PageHeading>
      <Notice
        kind="error"
        actions={
          <Button variant="second" onClick={reset}>
            {t("common.tryAgain")}
          </Button>
        }
      >
        {t("files.failed")}
      </Notice>
    </div>
  );
}

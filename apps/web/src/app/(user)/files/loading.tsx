import { useTranslations } from "next-intl";
import { Placeholder } from "@/components/Placeholder/index.tsx";

export default function Loading() {
  const t = useTranslations("files");
  return (
    <div className="wrap column">
      <h1>{t("title")}</h1>
      <Placeholder rows={5} />
    </div>
  );
}

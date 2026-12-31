import { useTranslations } from "next-intl";
import { Sheet, type SheetProps } from "../Sheet/index.tsx";
import css from "./Stage.module.css";

/** C-02: the mat with the sheet, and a caption that says the same in words. */
export function Stage({ pageCount = 1, empty, ...sheet }: SheetProps & { pageCount?: number; empty?: boolean }) {
  const t = useTranslations("convert");
  const { formats, options, title } = sheet;
  const pdf = formats.includes("pdf");
  const kinds = pdf && formats.includes("epub") ? t("both") : pdf ? t("pdf") : t("epub");
  const facts = [
    kinds,
    ...(pdf ? [options.pageSize === "A4" ? t("a4") : t("letter"), options.orientation === "portrait" ? t("portraitLower") : t("landscapeLower")] : []),
    ...(pageCount > 1 ? [t("captionPages", { count: pageCount })] : []),
  ];
  return (
    <div className="stage on-mat">
      <div className="stage__inner">
        <Sheet {...sheet} several={pageCount > 1} />
        <div className={css.caption}>
          {title && (
            <div className={`${css.title} foreign`} dir="auto">
              {title}
            </div>
          )}
          <div className={css.facts}>{empty ? t("captionEmpty") : facts.join(", ")}</div>
        </div>
      </div>
    </div>
  );
}

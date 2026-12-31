import type { ConversionState } from "@app/shared";
import { useTranslations } from "next-intl";
import { Icon, type IconName } from "../Icon/index.tsx";
import css from "./StatusLabel.module.css";

const ICONS: Record<ConversionState, IconName> = { queued: "clock", running: "loader-circle", completed: "circle-check", failed: "circle-x", cancelled: "ban", expired: "calendar-x" };

/** C-13 */
export function StatusLabel({ status, skipped = 0 }: { status: ConversionState; skipped?: number }) {
  const t = useTranslations("status");
  const partial = status === "completed" && skipped > 0;
  return (
    <span className={css.label} data-status={partial ? "partial" : status}>
      <Icon name={partial ? "triangle-alert" : ICONS[status]} turning={status === "running"} />
      {partial ? t("skipped", { count: skipped }) : t(status)}
    </span>
  );
}

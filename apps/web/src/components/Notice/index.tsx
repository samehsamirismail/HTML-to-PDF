import type { ReactNode } from "react";
import { Icon, type IconName } from "../Icon/index.tsx";
import css from "./Notice.module.css";

export type NoticeKind = "note" | "success" | "warning" | "error";
const ICONS: Record<NoticeKind, IconName> = { note: "circle-alert", success: "circle-check", warning: "triangle-alert", error: "circle-x" };

/** C-12. The region is always in the page, so screen readers hear a text that arrives later. */
export function Notice({ kind = "note", children, actions }: { kind?: NoticeKind; children?: ReactNode; actions?: ReactNode }) {
  return (
    <div role={kind === "error" ? "alert" : "status"} className={children ? css.region : css.empty}>
      {children && (
        <div className={css.notice} data-kind={kind}>
          <Icon name={ICONS[kind]} />
          <div className={css.body}>
            <div>{children}</div>
            {actions && <div className="row">{actions}</div>}
          </div>
        </div>
      )}
    </div>
  );
}

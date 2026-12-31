import type { ReactNode } from "react";
import css from "./EmptyState.module.css";

/** C-20 */
export const EmptyState = ({ text, action }: { text: string; action?: ReactNode }) => (
  <div className={css.empty}>
    <p>{text}</p>
    {action}
  </div>
);

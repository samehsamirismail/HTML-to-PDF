"use client";
import { useTranslations } from "next-intl";
import { useState, type ReactNode } from "react";
import { call } from "@/client/api.ts";
import { useAction, useFailureText } from "@/client/hooks.ts";
import { Button } from "../Button/index.tsx";
import { EmptyState } from "../EmptyState/index.tsx";
import { Notice } from "../Notice/index.tsx";
import css from "./AdminTable.module.css";

type Column<Row> = { title: string; cell: (row: Row) => ReactNode; numeric?: boolean; hiddenTitle?: boolean };
type Props<Row> = {
  /** The accessible name of the region that scrolls sideways. */
  name: string;
  columns: Column<Row>[];
  first: { items: Row[]; nextCursor: string | null };
  /** Where "Show 25 more" gets the next rows. */
  more?: string;
  keyOf: (row: Row) => string;
};

/** C-18 */
export function AdminTable<Row>({ name, columns, first, more, keyOf }: Props<Row>) {
  const t = useTranslations("admin");
  const text = useFailureText();
  const { busy, failure, run } = useAction();
  const [state, setState] = useState({ first, ...first });
  if (state.first !== first) setState({ first, ...first });
  const { items, nextCursor } = state;
  if (!items.length) return <EmptyState text={t("none")} />;
  const showMore = () =>
    run(async () => {
      const page = await call<Props<Row>["first"]>(`${more}${more!.includes("?") ? "&" : "?"}cursor=${encodeURIComponent(nextCursor!)}`);
      setState((old) => ({ ...old, items: [...old.items, ...page.items], nextCursor: page.nextCursor }));
    });
  return (
    <div className="stack">
      <div className={css.region} role="region" aria-label={name} tabIndex={0}>
        <table className={css.table}>
          <thead>
            <tr>
              {columns.map((column) => (
                <th key={column.title} scope="col" className={column.numeric ? css.end : undefined}>
                  {column.hiddenTitle ? <span className="visually-hidden">{column.title}</span> : column.title}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {items.map((row) => (
              <tr key={keyOf(row)}>
                {columns.map((column) => (
                  <td key={column.title} className={column.numeric ? css.end : undefined}>
                    {column.cell(row)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Notice kind="error">{failure && text(failure)}</Notice>
      {more && nextCursor && (
        <Button variant="second" busy={busy} onClick={showMore}>
          {t("showMore")}
        </Button>
      )}
    </div>
  );
}

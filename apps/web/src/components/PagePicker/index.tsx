"use client";
import { normalizeAddress, pageKey } from "@app/shared";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState, type DragEvent } from "react";
import { Button, IconButton } from "../Button/index.tsx";
import { Checkbox } from "../Checkbox/index.tsx";
import { AddressField } from "../Field/AddressField.tsx";
import { Field } from "../Field/index.tsx";
import { Icon } from "../Icon/index.tsx";
import css from "./PagePicker.module.css";

export type PickedPage = { address: string; title: string };
const STEP = 20;

/** The path of an address, which stands in for a missing title. */
export const pathOf = (address: string) => {
  const url = new URL(address);
  try {
    return decodeURI(url.pathname + url.search);
  } catch {
    return url.pathname + url.search;
  }
};

type Props = { host: string; links: { address: string; text: string }[]; pages: PickedPage[]; max: number; onPages: (pages: PickedPage[]) => void };

/** C-11 */
export function PagePicker({ host, links, pages, max, onPages }: Props) {
  const t = useTranslations("picker");
  const [filter, setFilter] = useState("");
  const [visible, setVisible] = useState(STEP);
  const [said, setSaid] = useState("");
  const [focus, setFocus] = useState<{ row: number; control: string } | null>(null);
  const [dragged, setDragged] = useState<number | null>(null);
  const list = useRef<HTMLOListElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);

  // Focus follows the row that moved, so keyboard users can press again.
  useEffect(() => {
    if (!focus) return;
    if (focus.row < 0) return heading.current?.focus();
    const row = list.current?.children[focus.row];
    const button = row?.querySelector<HTMLElement>(`[data-control="${focus.control}"]:not([aria-disabled])`) ?? row?.querySelector<HTMLElement>("[data-control]:not([aria-disabled])");
    button?.focus();
  }, [focus]);

  const chosen = new Set(pages.map((page) => pageKey(page.address)));
  const full = pages.length >= max;
  const words = filter.trim().toLowerCase();
  const matches = words ? links.filter((link) => `${link.text} ${link.address}`.toLowerCase().includes(words)) : links;

  const move = (from: number, to: number, control?: string) => {
    if (to < 0 || to >= pages.length || from === to) return;
    const next = [...pages];
    next.splice(to, 0, ...next.splice(from, 1));
    onPages(next);
    setSaid(t("moved", { position: to + 1, count: pages.length }));
    if (control) setFocus({ row: to, control });
  };
  const remove = (index: number, keepFocus = true) => {
    const next = pages.filter((_, at) => at !== index);
    onPages(next);
    setSaid(t("removed", { count: next.length }));
    if (keepFocus) setFocus({ row: next.length ? Math.min(index, next.length - 1) : -1, control: "remove" });
  };
  const add = (page: PickedPage) => {
    onPages([...pages, page]);
    setSaid(t("added", { count: pages.length + 1 }));
  };

  return (
    <div className="stack">
      <div role="status" className="visually-hidden">
        {said}
      </div>
      <div>
        <h3 ref={heading} tabIndex={-1}>
          {t("inFile", { count: pages.length, max })}
        </h3>
        <ol className={css.pages} ref={list}>
          {pages.map((page, index) => (
            <li
              key={page.address}
              draggable
              data-dragged={dragged === index || undefined}
              onDragStart={(event: DragEvent) => {
                event.dataTransfer.effectAllowed = "move";
                setDragged(index);
              }}
              onDragOver={(event) => {
                event.preventDefault();
                if (dragged !== null && dragged !== index) {
                  move(dragged, index);
                  setDragged(index);
                }
              }}
              onDragEnd={() => setDragged(null)}
            >
              <span className={css.handle} title={t("drag")}>
                <Icon name="grip-vertical" />
              </span>
              <span className={css.number}>{index + 1}</span>
              <div className={css.page}>
                <div className="foreign strong" dir="auto">
                  {page.title || pathOf(page.address)}
                </div>
                <div className={`${css.path} foreign`} dir="ltr">
                  {pathOf(page.address)}
                </div>
              </div>
              <div className={css.controls}>
                <IconButton icon="arrow-up" data-control="up" label={t("moveUp", { title: page.title })} unavailable={index === 0} onClick={() => move(index, index - 1, "up")} />
                <IconButton icon="arrow-down" data-control="down" label={t("moveDown", { title: page.title })} unavailable={index === pages.length - 1} onClick={() => move(index, index + 1, "down")} />
                <IconButton icon="x" data-control="remove" label={t("remove", { title: page.title })} onClick={() => remove(index)} />
              </div>
            </li>
          ))}
        </ol>
        {full && <p className="support">{t("full", { max })}</p>}
      </div>
      <div className="stack">
        {links.length === 0 ? (
          <p>{t("none")}</p>
        ) : (
          <>
            <h3>{t("links", { count: links.length })}</h3>
            <Field label={t("filter")} dir="auto" type="search" value={filter} onValue={(text) => (setFilter(text), setVisible(STEP))} />
            {matches.length === 0 && <p>{t("noMatch")}</p>}
            <ul className={css.links}>
              {matches.slice(0, visible).map((link) => {
                const key = pageKey(link.address);
                const checked = chosen.has(key);
                return (
                  <li key={link.address}>
                    <Checkbox checked={checked} unavailable={full && !checked} onValue={(on) => (on ? add({ address: link.address, title: link.text }) : remove(pages.findIndex((page) => pageKey(page.address) === key), false))}>
                      <span className="foreign" dir="auto">
                        {link.text || pathOf(link.address)}
                      </span>
                    </Checkbox>
                  </li>
                );
              })}
            </ul>
            {matches.length > visible && (
              <Button variant="second" onClick={() => setVisible(visible + STEP)}>
                {t("showMore", { count: Math.min(STEP, matches.length - visible) })}
              </Button>
            )}
          </>
        )}
        {!full && <AddPage host={host} chosen={chosen} onAdd={add} />}
      </div>
    </div>
  );
}

/** MUL-03: an address typed by hand, on the same host only. */
function AddPage({ host, chosen, onAdd }: { host: string; chosen: Set<string>; onAdd: (page: PickedPage) => void }) {
  const t = useTranslations();
  const [open, setOpen] = useState(false);
  const [value, setValue] = useState("");
  const [error, setError] = useState<string>();
  if (!open) {
    return (
      <div>
        <Button variant="second" onClick={() => setOpen(true)}>
          {t("picker.addOther")}
        </Button>
      </div>
    );
  }
  const add = () => {
    const found = normalizeAddress(value);
    if (!found.ok) return setError(t(`errors.${found.code}`));
    if (found.host !== host) return setError(t("fields.otherHost", { host }));
    if (!chosen.has(pageKey(found.url))) onAdd({ address: found.url, title: "" });
    setValue("");
  };
  return (
    <AddressField
      autoFocus
      label={t("picker.addAddress", { host })}
      placeholder={`${host}/page`}
      value={value}
      error={error}
      onValue={(text) => (setValue(text), setError(undefined))}
      onKeyDown={(event) => {
        if (event.key !== "Enter") return;
        event.preventDefault();
        add();
      }}
      beside={
        <Button variant="second" onClick={add}>
          {t("picker.addPage")}
        </Button>
      }
    />
  );
}

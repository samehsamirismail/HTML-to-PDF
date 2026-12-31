"use client";
import { CONVERSION_STATES, type Format } from "@app/shared";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition, type ReactNode } from "react";
import { call } from "@/client/api.ts";
import { download } from "@/client/download.ts";
import { useAction, useFailureText } from "@/client/hooks.ts";
import { Button, ButtonLink } from "@/components/Button/index.tsx";
import { Dialog } from "@/components/Dialog/index.tsx";
import { EmptyState } from "@/components/EmptyState/index.tsx";
import { Field } from "@/components/Field/index.tsx";
import { SelectField } from "@/components/Field/SelectField.tsx";
import { Icon } from "@/components/Icon/index.tsx";
import { formatSize, LocalDate, useInBrowser } from "@/components/LocalDate/index.tsx";
import { Menu } from "@/components/Menu/index.tsx";
import { Notice } from "@/components/Notice/index.tsx";
import { StatusLabel } from "@/components/StatusLabel/index.tsx";
import type { ConversionView, ListQuery } from "@/server/services/conversions.ts";
import css from "./files.module.css";

type List = { items: ConversionView[]; nextCursor: string | null; any: boolean };
type Query = Omit<ListQuery, "cursor">;

export function FileList({ list, query, days }: { list: List; query: Query; days: number }) {
  const t = useTranslations("files");
  const tc = useTranslations();
  const router = useRouter();
  const path = usePathname();
  const [, startMove] = useTransition();
  const [search, setSearch] = useState(query.search ?? "");
  // Rows added by "Show 25 more" and rows deleted here, on top of what the server sent.
  const [state, setState] = useState({ list, items: list.items, cursor: list.nextCursor });
  if (state.list !== list) setState({ list, items: list.items, cursor: list.nextCursor });
  const [notice, setNotice] = useState("");
  const filtered = Boolean(query.search || query.format || query.status);
  const { items, cursor } = state;

  const go = (change: Partial<Query>) => {
    const next = { ...query, search, ...change };
    const entries = Object.entries(next).filter((entry): entry is [string, string] => Boolean(entry[1]));
    const text = new URLSearchParams(entries).toString();
    startMove(() => router.replace(text ? `${path}?${text}` : path, { scroll: false }));
  };
  const latest = useRef(go);
  useEffect(() => {
    latest.current = go;
  });
  useEffect(() => {
    if (search.trim() === (query.search ?? "")) return;
    const timer = setTimeout(() => latest.current({ search: search.trim() }), 300);
    return () => clearTimeout(timer);
  }, [search, query.search]);

  const more = useAction();
  const text = useFailureText();
  const showMore = () =>
    more.run(async () => {
      const entries = Object.entries({ ...query, cursor }).filter((entry): entry is [string, string] => Boolean(entry[1]));
      const page = await call<List>(`/api/conversions?${new URLSearchParams(entries)}`);
      setState((old) => ({ ...old, items: [...old.items, ...page.items], cursor: page.nextCursor }));
    });

  const downloads = useAction();
  const [doomed, setDoomed] = useState<ConversionView | null>(null);
  const deleting = useAction();
  const body = useRef<HTMLDivElement>(null);
  const remove = () =>
    deleting.run(async () => {
      const index = items.findIndex((item) => item.id === doomed!.id);
      await call(`/api/conversions/${doomed!.id}`, { method: "DELETE" });
      setState((old) => ({ ...old, items: old.items.filter((item) => item.id !== doomed!.id) }));
      setDoomed(null);
      setNotice(t("deleted"));
      // The server knows whether other rows are left, and which screen to show if not.
      if (items.length === 1) router.refresh();
      requestAnimationFrame(() => {
        const titles = [...(body.current?.querySelectorAll<HTMLElement>("[data-title]") ?? [])].filter((title) => title.offsetParent);
        (titles[Math.min(index, titles.length - 1)] ?? document.querySelector<HTMLElement>("h1"))?.focus();
      });
    });

  const actions = (item: ConversionView): Actions => ({
    item,
    downloading: downloads.busy,
    onDownload: (fileId) => {
      setNotice("");
      void downloads.run(() => download(fileId));
    },
    onDelete: () => {
      setNotice("");
      setDoomed(item);
    },
  });

  return (
    <div className={css.area}>
      <Notice kind="success">{notice}</Notice>
      <Notice kind="error">{downloads.failure && tc("job.downloadFailed")}</Notice>
      {!list.any && !filtered ? (
        <EmptyState text={t("empty")} action={<ButtonLink variant="second" href="/convert">{t("convert")}</ButtonLink>} />
      ) : (
        <>
          <form className={css.filters} role="search" onSubmit={(event) => (event.preventDefault(), go({ search: search.trim() }))}>
            <Field label={t("search")} type="search" dir="auto" maxLength={200} value={search} onValue={setSearch} />
            <SelectField label={t("format")} value={query.format ?? ""} onValue={(format) => go({ format: (format || undefined) as Query["format"] })} options={[["", t("all")], ["pdf", tc("convert.pdf")], ["epub", tc("convert.epub")]]} />
            <SelectField label={t("status")} value={query.status ?? ""} onValue={(status) => go({ status: (status || undefined) as Query["status"] })} options={[["", t("all")], ...CONVERSION_STATES.map((state): [string, string] => [state, tc(`status.${state}`)])]} />
          </form>
          <div role="status" className="visually-hidden">
            {cursor ? t("resultsMore", { count: items.length }) : t("results", { count: items.length })}
          </div>
          <p className="support soft">{t("kept", { days })}</p>
          {items.length === 0 ? (
            <EmptyState
              text={t("noMatch")}
              action={
                <Button
                  variant="quiet"
                  onClick={() => {
                    setSearch("");
                    go({ search: undefined, format: undefined, status: undefined });
                  }}
                >
                  {t("clear")}
                </Button>
              }
            />
          ) : (
            <div ref={body}>
              <table className={css.table}>
                <thead>
                  <tr>
                    {(["document", "format", "status", "date", "size", "expires"] as const).map((key) => (
                      <th key={key} scope="col" className={key === "size" ? css.end : undefined}>
                        {t(key)}
                      </th>
                    ))}
                    <th scope="col">
                      <span className="visually-hidden">{t("actions")}</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {items.map((item) => (
                    <tr key={item.id}>
                      <td className={css.document}>
                        <Title item={item} />
                      </td>
                      <td>{formatNames(item.formats, tc("convert.both"))}</td>
                      <td>
                        <StatusLabel status={item.status} skipped={item.skipped.length} />
                      </td>
                      <td>
                        <LocalDate iso={item.createdAt} />
                      </td>
                      <td className={css.end}>{item.files.map((file) => <div key={file.id}>{formatSize(file.sizeBytes)}</div>)}</td>
                      <td>
                        <Expiry item={item} />
                      </td>
                      <td>
                        <RowActions {...actions(item)} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <ul className={css.list}>
                {items.map((item) => (
                  <li key={item.id}>
                    <Title item={item} />
                    <div className="support soft">
                      {formatNames(item.formats, tc("convert.both"))}, <LocalDate iso={item.createdAt} />
                      {item.files.length > 0 && `, ${item.files.map((file) => formatSize(file.sizeBytes)).join(" + ")}`}
                    </div>
                    <div className={css.state}>
                      <StatusLabel status={item.status} skipped={item.skipped.length} />
                      <Expiry item={item} />
                    </div>
                    <RowActions {...actions(item)} />
                  </li>
                ))}
              </ul>
            </div>
          )}
          <Notice kind="error">{more.failure && text(more.failure)}</Notice>
          {cursor && (
            <Button variant="second" busy={more.busy} onClick={showMore}>
              {t("showMore")}
            </Button>
          )}
        </>
      )}
      <Dialog open={doomed !== null} title={t("deleteTitle")} keep={t("keep")} confirm={t("deleteFile")} busyLabel={t("deleting")} busy={deleting.busy} onClose={() => setDoomed(null)} onConfirm={remove}>
        <Notice kind="error">{deleting.failure && text(deleting.failure)}</Notice>
        <p className="foreign">{t.rich("deleteText", { title: () => <bdi>{doomed?.title}</bdi> })}</p>
      </Dialog>
    </div>
  );
}

const formatNames = (formats: Format[], both: string): ReactNode => (formats.length > 1 ? both : formats[0]!.toUpperCase());

function Title({ item }: { item: ConversionView }) {
  return (
    <>
      <Link prefetch={false} href={`/conversions/${item.id}`} data-title className={`${css.title} foreign`} dir="auto">
        {item.title}
      </Link>
      <div className="support soft foreign" dir="ltr">
        {item.site}
      </div>
    </>
  );
}

function Expiry({ item }: { item: ConversionView }) {
  const t = useTranslations("files");
  const inBrowser = useInBrowser();
  if (item.status !== "completed" || !item.expiresAt) return null;
  const days = inBrowser ? calendarDaysUntil(item.expiresAt) : 99;
  if (days > 3) return <span className="support"><LocalDate iso={item.expiresAt} /></span>;
  return (
    <span className={css.soon}>
      <Icon name="triangle-alert" />
      {days <= 0 ? t("expiresToday") : days === 1 ? t("expiresTomorrow") : t("expiresIn", { days })}
    </span>
  );
}

const calendarDaysUntil = (iso: string) => Math.round((new Date(iso).setHours(0, 0, 0, 0) - new Date().setHours(0, 0, 0, 0)) / 86_400_000);

type Actions = { item: ConversionView; downloading: boolean; onDownload: (fileId: string) => void; onDelete: () => void };

/** C-15, last column */
function RowActions({ item, downloading, onDownload, onDelete }: Actions) {
  const t = useTranslations("files");
  const tc = useTranslations("convert");
  const page = `/conversions/${item.id}`;
  const live = item.status === "queued" || item.status === "running";
  return (
    <div className={css.actions}>
      {item.files.map((file) => (
        <Button key={file.id} variant="second" icon="download" busy={downloading} aria-label={t("downloadOf", { format: tc(file.format), title: item.title })} onClick={() => onDownload(file.id)}>
          {item.files.length > 1 ? tc(file.format) : t("download")}
        </Button>
      ))}
      {live && (
        <ButtonLink variant="second" href={page}>
          {t("viewProgress")}
        </ButtonLink>
      )}
      {item.status === "failed" && (
        <ButtonLink variant="second" href={page}>
          {t("seeWhy")}
        </ButtonLink>
      )}
      {item.status === "expired" && (
        <ButtonLink variant="second" href={`/convert?from=${item.id}`}>
          {t("again")}
        </ButtonLink>
      )}
      <Menu label={t("moreFor", { title: item.title })} button={t("more")}>
        {item.status !== "expired" && !live && (
          <Link prefetch={false} href={`/convert?from=${item.id}`}>
            <Icon name="rotate-cw" />
            {t("again")}
          </Link>
        )}
        <button type="button" className={live || item.status === "expired" ? "danger" : "divided danger"} onClick={onDelete}>
          <Icon name="trash-2" />
          {t("delete")}
        </button>
      </Menu>
    </div>
  );
}

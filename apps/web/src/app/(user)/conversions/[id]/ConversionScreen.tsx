"use client";
import { useTranslations } from "next-intl";
import { useCallback, useEffect, useState } from "react";
import { call, Failure } from "@/client/api.ts";
import { download } from "@/client/download.ts";
import { useAction, useFailureText } from "@/client/hooks.ts";
import { Button, ButtonLink } from "@/components/Button/index.tsx";
import { Dialog } from "@/components/Dialog/index.tsx";
import { formatSize, LocalDate } from "@/components/LocalDate/index.tsx";
import { Notice } from "@/components/Notice/index.tsx";
import { PageHeading } from "@/components/PageHeading/index.tsx";
import { Stage } from "@/components/Stage/index.tsx";
import { StepList } from "@/components/StepList/index.tsx";
import type { ConversionDetail } from "@/server/services/conversions.ts";

const isLive = (conversion: ConversionDetail) => conversion.status === "queued" || conversion.status === "running";
const ACTIONS_AFTER = { retry: ["SITE_UNREACHABLE", "TOO_SLOW", "INTERNAL_ERROR"], options: ["NO_CONTENT", "FILE_TOO_LARGE"] };

/** S-06 */
export function ConversionScreen({ initial }: { initial: ConversionDetail }) {
  const t = useTranslations();
  const text = useFailureText();
  const [conversion, setConversion] = useState(initial);
  const [offline, setOffline] = useState(false);
  const [asking, setAsking] = useState(false);
  const cancelling = useAction();
  const live = isLive(conversion);
  const { id, status, formats, options, title, site, dir } = conversion;

  const refresh = useCallback(async () => {
    try {
      setConversion(await call<ConversionDetail>(`/api/conversions/${id}`));
      setOffline(false);
    } catch (error) {
      if (error instanceof Failure && error.code === "OFFLINE") setOffline(true);
      else if (error instanceof Failure && error.code === "NOT_FOUND") location.reload();
    }
  }, [id]);
  // Every 2 seconds, or every 10 in a background tab, until the conversion ends.
  useEffect(() => {
    if (!live) return;
    let timer: ReturnType<typeof setTimeout>;
    let stopped = false;
    const next = () => {
      timer = setTimeout(async () => {
        await refresh();
        if (!stopped) next();
      }, document.hidden ? 10_000 : 2_000);
    };
    next();
    const wake = () => void (document.hidden || refresh());
    document.addEventListener("visibilitychange", wake);
    addEventListener("online", wake);
    return () => {
      stopped = true;
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", wake);
      removeEventListener("online", wake);
    };
  }, [live, refresh]);

  const cancel = () =>
    cancelling.run(
      async () => {
        await call(`/api/conversions/${id}/cancel`, { method: "POST", body: {} });
        await refresh();
        setAsking(false);
      },
      // It ended a moment ago, so show how.
      (failure) => {
        setAsking(false);
        if (failure.code !== "STATE_CHANGED") return false;
        void refresh();
        return true;
      },
    );

  const heading = {
    queued: t("job.converting", { title }),
    running: t("job.converting", { title }),
    completed: conversion.files.length > 1 ? t("job.readyBoth") : t("job.ready"),
    failed: t("job.failed"),
    cancelled: t("job.cancelled"),
    expired: formats.length > 1 ? t("job.expiredMany") : t("job.expired"),
  }[status];
  const groups = status !== "running" && status !== "queued" ? 3 : conversion.step === "building_epub" ? 2 : conversion.step === "building_pdf" ? 1 : 0;

  return (
    <div className="bench">
      <title>{heading}</title>
      <div className="bench__work">
        <PageHeading focusOn={live ? "live" : status}>
          <bdi className="foreign">{heading}</bdi>
        </PageHeading>
        {live && (
          <>
            <StepList waiting={status === "queued"} ahead={conversion.ahead} step={conversion.step} done={conversion.pagesDone} total={conversion.pagesTotal} formats={formats} />
            <Notice>{offline && t("job.offline")}</Notice>
            <p>{t("job.canClose")}</p>
            <Notice kind="error">{cancelling.failure && text(cancelling.failure)}</Notice>
            <div className="row">
              <Button variant="second" busy={cancelling.busy && !asking} onClick={() => (conversion.countsIfCancelled ? setAsking(true) : void cancel())}>
                {cancelling.busy && !asking ? t("job.cancelling") : t("job.cancel")}
              </Button>
            </div>
            <Dialog open={asking} title={t("job.cancelTitle")} keep={t("job.keep")} confirm={t("job.cancel")} busyLabel={t("job.cancelling")} busy={cancelling.busy} onClose={() => setAsking(false)} onConfirm={cancel}>
              <p>{t("job.cancelText")}</p>
            </Dialog>
          </>
        )}
      </div>

      <Stage title={title} site={site} dir={dir} formats={formats} options={options} pageCount={conversion.pagesTotal} groups={groups} settle={status === "completed" && initial.status !== "completed"} />

      <div className="bench__work">{!live && <Outcome conversion={conversion} />}</div>
    </div>
  );
}

function Outcome({ conversion }: { conversion: ConversionDetail }) {
  const t = useTranslations();
  const { id, status, title, files, notes, skipped, expiresAt, errorCode } = conversion;
  const downloading = useAction();
  const [active, setActive] = useState("");
  const again = `/convert?from=${id}`;
  const optionsLink = errorCode === "NO_CONTENT" ? `${again}&layout=original` : `${again}&options=1`;
  const another = (main?: boolean) => (
    <ButtonLink variant={main ? "main" : "second"} href="/convert">
      {t("job.convertAnother")}
    </ButtonLink>
  );
  const retry = (main?: boolean) => (
    <ButtonLink variant={main ? "main" : "second"} icon="rotate-cw" href={again}>
      {t("common.tryAgain")}
    </ButtonLink>
  );
  const change = (main?: boolean) => (
    <ButtonLink variant={main ? "main" : "second"} href={optionsLink}>
      {t("job.changeOptions")}
    </ButtonLink>
  );

  if (status === "completed") {
    return (
      <>
        <p className="foreign strong" dir="auto">
          {title}
        </p>
        <Notice kind="error">{downloading.failure && t("job.downloadFailed")}</Notice>
        <div className="row">
          {files.map((file) => {
            const busy = downloading.busy && active === file.id;
            return (
              <Button
                key={file.id}
                large
                icon="download"
                busy={busy}
                onClick={() => {
                  setActive(file.id);
                  void downloading.run(() => download(file.id));
                }}
              >
                {busy ? t("job.preparing") : `${t("job.download", { format: t(`convert.${file.format}`) })}, ${formatSize(file.sizeBytes)}`}
              </Button>
            );
          })}
        </div>
        {expiresAt && <p className="support soft">{t.rich("job.expires", { date: () => <LocalDate iso={expiresAt} /> })}</p>}
        {notes.includes("whole_page_used") && <Notice>{t("job.wholePage")}</Notice>}
        {notes.includes("images_skipped") && <Notice>{t("job.imagesSkipped")}</Notice>}
        {skipped.length > 0 && (
          <>
            <Notice kind="warning">{t("job.skippedTitle", { count: skipped.length })}</Notice>
            <section aria-labelledby="skipped" className="stack">
              <h2 id="skipped">{t("job.skippedList")}</h2>
              <ul>
                {skipped.map((page) => (
                  <li key={page.address}>
                    <span className="foreign" dir="ltr">
                      {page.address}
                    </span>
                    <div className="support soft">{t(`errors.${page.code}`)}</div>
                  </li>
                ))}
              </ul>
            </section>
          </>
        )}
        <div className="row">{another()}</div>
      </>
    );
  }
  if (status === "failed") {
    const code = errorCode ?? "INTERNAL_ERROR";
    const order = ACTIONS_AFTER.options.includes(code) ? ["change", "retry"] : ACTIONS_AFTER.retry.includes(code) ? ["retry", "change"] : ["another", "retry", "change"];
    const buttons = { another, retry, change };
    return (
      <>
        <p>{t(`errors.${code}`)}</p>
        <div className="row">
          {order.map((name, index) => (
            <span key={name}>{buttons[name as keyof typeof buttons](index === 0)}</span>
          ))}
        </div>
      </>
    );
  }
  if (status === "cancelled") {
    return (
      <>
        <p>{t("job.cancelledText")}</p>
        <div className="row">
          {another(true)}
          {change()}
        </div>
      </>
    );
  }
  return (
    <>
      <p>{t("job.expiredText")}</p>
      <div className="row">
        <ButtonLink icon="rotate-cw" href={again}>
          {t("job.convertAgain")}
        </ButtonLink>
      </div>
    </>
  );
}

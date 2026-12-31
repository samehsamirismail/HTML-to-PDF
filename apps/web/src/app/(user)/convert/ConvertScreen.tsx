"use client";
import { normalizeAddress, pageKey, type CheckResult, type ConversionOptions, type Format } from "@app/shared";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useEffect, useEffectEvent, useRef, useState, type FormEvent } from "react";
import { call, Failure } from "@/client/api.ts";
import { useAction, useFailureText } from "@/client/hooks.ts";
import { pending } from "@/client/pending.ts";
import { Button, ButtonLink } from "@/components/Button/index.tsx";
import { Checkbox } from "@/components/Checkbox/index.tsx";
import { ChoiceGroup } from "@/components/ChoiceGroup/index.tsx";
import { AddressField } from "@/components/Field/AddressField.tsx";
import { Field } from "@/components/Field/index.tsx";
import { Notice } from "@/components/Notice/index.tsx";
import { PageHeading } from "@/components/PageHeading/index.tsx";
import { PagePicker, type PickedPage } from "@/components/PagePicker/index.tsx";
import { Placeholder } from "@/components/Placeholder/index.tsx";
import { Stage } from "@/components/Stage/index.tsx";
import type { CheckView } from "@/server/services/checks.ts";
import css from "./convert.module.css";

type Quota = { limit: number; left: number; nextAt: string | null };
type Start = { address: string; pages: string[]; formats: Format[]; options: ConversionOptions };
type Props = { quota: Quota; needsRights: boolean; maxPages: number; start: Start | null; openOptions: boolean };
type Checked = { id: string; typed: string; result: CheckResult };

const DEFAULTS: ConversionOptions = { title: "", layout: "clean", pageSize: "A4", orientation: "portrait", images: true };
/** DESIGN.md 9.3: these belong under the address field, and the rest are notices. */
const UNDER_FIELD = ["INVALID_ADDRESS", "ADDRESS_NOT_ALLOWED"];

/** S-05 */
export function ConvertScreen({ quota, needsRights, maxPages, start, openOptions }: Props) {
  const t = useTranslations();
  const router = useRouter();
  const text = useFailureText();
  const [address, setAddress] = useState(start?.address ?? "");
  const [checked, setChecked] = useState<Checked | null>(null);
  const [addressError, setAddressError] = useState<string>();
  const [formats, setFormats] = useState<Format[]>(start?.formats ?? ["pdf"]);
  const [options, setOptions] = useState<ConversionOptions>({ ...DEFAULTS, ...start?.options });
  const [several, setSeveral] = useState(false);
  const [pages, setPages] = useState<PickedPage[]>([]);
  const [rights, setRights] = useState(false);
  const [rightsError, setRightsError] = useState<string>();
  const checking = useAction();
  const converting = useAction();
  const addressForm = useRef<HTMLFormElement>(null);
  const rightsBox = useRef<HTMLDivElement>(null);
  // The same key for repeated presses, so one press never makes two conversions.
  const [submitKey, setSubmitKey] = useState("");

  const pdf = formats.includes("pdf");
  const epub = formats.includes("epub");
  const set = (change: Partial<ConversionOptions>) => setOptions((old) => ({ ...old, ...change }));

  const check = (typed: string, earlier?: Start) => {
    setAddressError(undefined);
    converting.clear();
    const found = normalizeAddress(typed);
    if (!found.ok) {
      setChecked(null);
      setAddressError(typed.trim() ? t(`errors.${found.code}`) : t("fields.addressMissing"));
      addressForm.current?.querySelector("input")?.focus();
      return;
    }
    void checking.run(
      async () => {
        setChecked(null);
        const { id } = await call<{ id: string }>("/api/checks", { method: "POST", body: { address: typed } });
        const result = await waitForCheck(id);
        const first = { address: result.finalAddress, title: result.title };
        const titles = new Map(result.links.map((link) => [pageKey(link.address), link.text]));
        const again = earlier && earlier.pages.length > 1 ? earlier.pages : [];
        setPages(again.length ? again.map((page) => ({ address: page, title: pageKey(page) === pageKey(first.address) ? first.title : (titles.get(pageKey(page)) ?? "") })) : [first]);
        setSeveral(again.length > 0);
        set({ title: earlier?.options.title || result.title });
        setChecked({ id, typed, result });
        setSubmitKey(crypto.randomUUID());
      },
      (failure) => {
        if (!UNDER_FIELD.includes(failure.code)) return false;
        setAddressError(text(failure));
        return true;
      },
    );
  };

  // The address from the home page or from an earlier conversion is checked at once (US-01).
  const begin = useEffectEvent(() => {
    const waiting = start ? "" : pending.get("address");
    if (waiting) {
      pending.set("address", "");
      setAddress(waiting);
      check(waiting);
    } else if (start) check(start.address, start);
  });
  useEffect(() => {
    const timer = setTimeout(begin);
    return () => clearTimeout(timer);
  }, []);

  const convert = (event: FormEvent) => {
    event.preventDefault();
    if (!checked || quota.left === 0) return;
    if (needsRights && !rights) {
      setRightsError(t("fields.rights"));
      rightsBox.current?.querySelector("input")?.focus();
      return;
    }
    void converting.run(async () => {
      const body = {
        checkId: checked.id,
        formats,
        options: { ...options, title: options.title.trim(), layout: pdf ? options.layout : "clean" },
        pages: several ? pages.map((page) => page.address) : [checked.result.finalAddress],
        rightsConfirmed: rights,
      };
      const { id } = await call<{ id: string }>("/api/conversions", { method: "POST", body, headers: { "idempotency-key": submitKey } });
      router.push(`/conversions/${id}`);
    });
  };

  const { result } = checked ?? {};
  const host = result && new URL(result.finalAddress).hostname;
  const redirected = result && checked && normalizedKey(checked.typed) !== pageKey(result.finalAddress);
  const failure = converting.failure;
  const button = pdf && epub ? t("convert.toBoth") : pdf ? t("convert.toPdf") : t("convert.toEpub");

  return (
    <div className="bench">
      <div className="bench__work">
        <PageHeading>{t("convert.title")}</PageHeading>
        <form
          ref={addressForm}
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            check(address);
          }}
        >
          <AddressField
            value={address}
            error={addressError}
            hint={!checked && !checking.busy && !checking.failure ? t("convert.hint") : undefined}
            onValue={(value) => {
              setAddress(value);
              setAddressError(undefined);
            }}
            beside={
              <CheckButton busy={checking.busy} again={checked !== null}>
                {checking.busy ? t("convert.checking") : t("convert.check")}
              </CheckButton>
            }
          />
        </form>
        <Notice
          kind="error"
          actions={
            checking.failure &&
            (["SITE_UNREACHABLE", "TOO_SLOW", "INTERNAL_ERROR", "OFFLINE"].includes(checking.failure.code) ? (
              <Button variant="second" icon="rotate-cw" onClick={() => check(address, start?.address === address ? start : undefined)}>
                {t("common.tryAgain")}
              </Button>
            ) : null)
          }
        >
          {checking.failure && text(checking.failure)}
        </Notice>
        <div role="status" className="visually-hidden">
          {checking.busy ? t("convert.opening") : result ? t("convert.found", { title: result.title || host! }) : ""}
        </div>
        {checking.busy && <Placeholder label={t("convert.opening")} />}
        {result && (
          <section aria-labelledby="details">
            <h2 id="details" className={`${css.pageTitle} foreign`} dir="auto" lang={result.lang}>
              {result.title || host}
            </h2>
            <dl className={css.facts}>
              <div>
                <dt>{t("convert.site")}</dt>
                <dd dir="ltr">{host}</dd>
              </div>
              <div>
                <dt>{t("convert.language")}</dt>
                <dd>{languageName(result.lang)}</dd>
              </div>
            </dl>
            {redirected && <p className="support foreign">{t("convert.leadsTo", { address: result.finalAddress })}</p>}
            <Button
              variant="quiet"
              onClick={() => {
                const input = addressForm.current?.querySelector("input");
                input?.focus();
                input?.select();
              }}
            >
              {t("convert.useOther")}
            </Button>
          </section>
        )}
      </div>

      <Stage title={result ? options.title || result.title || host : undefined} site={host} dir={result?.dir} formats={formats} options={options} pageCount={several ? pages.length : 1} empty={!result} />

      {result && (
        <form className={`bench__work ${css.options}`} noValidate onSubmit={convert}>
          <ChoiceGroup
            legend={t("convert.format")}
            value={pdf && epub ? "both" : pdf ? "pdf" : "epub"}
            onValue={(value) => setFormats(value === "both" ? ["pdf", "epub"] : [value])}
            choices={[
              { value: "pdf", label: t("convert.pdf"), text: t("convert.pdfText") },
              { value: "epub", label: t("convert.epub"), text: t("convert.epubText") },
              { value: "both", label: t("convert.both"), text: t("convert.bothText") },
            ]}
          />
          {pdf && (
            <ChoiceGroup
              legend={t("convert.layout")}
              value={options.layout}
              onValue={(layout) => set({ layout })}
              note={epub ? t("convert.epubClean") : undefined}
              choices={[
                { value: "clean", label: t("convert.clean"), text: t("convert.cleanText") },
                { value: "original", label: t("convert.original"), text: t("convert.originalText") },
              ]}
            />
          )}
          <ChoiceGroup
            legend={t("convert.pages")}
            value={several ? "several" : "one"}
            onValue={(value) => setSeveral(value === "several")}
            choices={[
              { value: "one", label: t("convert.onePage") },
              { value: "several", label: t("convert.severalPages") },
            ]}
          />
          {several && <PagePicker host={host!} links={result.links} pages={pages} max={maxPages} onPages={setPages} />}
          <details className={css.more} open={openOptions || undefined}>
            <summary>
              <span className="strong">{t("convert.more")}</span>{" "}
              <span className="support soft">
                {[
                  ...(pdf ? [options.pageSize === "A4" ? t("convert.a4") : t("convert.letter"), options.orientation === "portrait" ? t("convert.portraitLower") : t("convert.landscapeLower")] : []),
                  options.images ? t("convert.imagesOn") : t("convert.imagesOff"),
                ].join(", ")}
              </span>
            </summary>
            <div className={css.moreBody}>
              <Field label={t("convert.docTitle")} dir="auto" maxLength={300} value={options.title} onValue={(title) => set({ title })} />
              <Checkbox checked={options.images} onValue={(images) => set({ images })}>
                {t("convert.images")}
              </Checkbox>
              {pdf && (
                <>
                  <ChoiceGroup
                    legend={t("convert.paper")}
                    value={options.pageSize}
                    onValue={(pageSize) => set({ pageSize })}
                    choices={[
                      { value: "A4", label: t("convert.a4") },
                      { value: "Letter", label: t("convert.letter") },
                    ]}
                  />
                  <ChoiceGroup
                    legend={t("convert.orientation")}
                    value={options.orientation}
                    onValue={(orientation) => set({ orientation })}
                    choices={[
                      { value: "portrait", label: t("convert.portrait") },
                      { value: "landscape", label: t("convert.landscape") },
                    ]}
                  />
                </>
              )}
            </div>
          </details>
          {needsRights && (
            <div ref={rightsBox}>
              <Checkbox
                checked={rights}
                error={rightsError}
                onValue={(value) => {
                  setRights(value);
                  setRightsError(undefined);
                }}
              >
                {t("convert.rights")}
              </Checkbox>
              <div>
                <Link prefetch={false} href="/terms" target="_blank">
                  {t("convert.readTerms")}
                  <span className="visually-hidden"> ({t("common.newWindow")})</span>
                </Link>
              </div>
            </div>
          )}
          <Notice
            kind="error"
            actions={
              failure?.code === "TOO_MANY_ACTIVE" ? (
                <ButtonLink variant="second" href="/files">
                  {t("files.viewProgress")}
                </ButtonLink>
              ) : null
            }
          >
            {failure && text(failure)}
          </Notice>
          {quota.left === 0 && (
            <Notice
              actions={
                <ButtonLink variant="second" href="/files">
                  {t("convert.goFiles")}
                </ButtonLink>
              }
            >
              {text(new Failure("LIMIT_REACHED", { retryAt: quota.nextAt ?? undefined }))}
            </Notice>
          )}
          <div className="row">
            <Button type="submit" large busy={converting.busy} unavailable={quota.left === 0 || (several && pages.length === 0)}>
              {converting.busy ? t("convert.starting") : button}
            </Button>
            <span className="support soft">{t("convert.quota", { left: quota.left, limit: quota.limit })}</span>
          </div>
        </form>
      )}
    </div>
  );
}

/** After a check, the convert button is the main one, so this one steps back. */
function CheckButton({ busy, again, children }: { busy: boolean; again: boolean; children: string }) {
  return (
    <Button type="submit" busy={busy} variant={again ? "second" : "main"}>
      {children}
    </Button>
  );
}

function normalizedKey(typed: string): string {
  const found = normalizeAddress(typed);
  return found.ok ? pageKey(found.url) : "";
}

function languageName(tag: string): string {
  try {
    return new Intl.DisplayNames(["en"], { type: "language" }).of(tag) ?? tag;
  } catch {
    return tag;
  }
}

async function waitForCheck(id: string): Promise<CheckResult> {
  for (;;) {
    const view = await call<CheckView>(`/api/checks/${id}`);
    if (view.status === "completed") return view.result;
    if (view.status === "failed") throw new Failure(view.errorCode);
    await new Promise((resolve) => setTimeout(resolve, 1000));
  }
}

import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { Sheet } from "@/components/Sheet/index.tsx";
import { env } from "@/server/env.ts";
import { viewerOfPage } from "@/server/page.ts";
import { StartForm } from "./StartForm.tsx";
import css from "./home.module.css";

export const generateMetadata = async (): Promise<Metadata> => ({ title: { absolute: env().APP_NAME }, description: (await getTranslations("home"))("lead") });

const SAMPLES = [
  { key: "english", image: "/samples/paper-sizes-en.png", pdf: "/samples/paper-sizes-en.pdf", epub: "/samples/paper-sizes-en.epub" },
  { key: "arabic", image: "/samples/paper-sizes-ar.png", pdf: "/samples/paper-sizes-ar.pdf", epub: "/samples/paper-sizes-ar.epub" },
] as const;

/** S-01 */
export default async function Home() {
  const t = await getTranslations("home");
  const viewer = await viewerOfPage();
  return (
    <>
      <div className="on-mat">
        <div className={`wrap ${css.opening}`}>
          <div className={css.words}>
            <h1>{t("title")}</h1>
            <p className={css.lead}>{t("lead")}</p>
            <StartForm signedIn={viewer?.user.role === "user"} />
          </div>
          <div className={css.sheets}>
            <Sheet title={t("sheetTitle")} site={t("sheetSite")} formats={["pdf", "epub"]} options={{ layout: "clean", pageSize: "A4", orientation: "portrait", images: true }} />
          </div>
        </div>
      </div>
      <div className={`wrap ${css.below}`}>
        <section aria-labelledby="samples">
          <h2 id="samples">{t("samples")}</h2>
          <p>{t("samplesText")}</p>
          <ul className={`plain-list ${css.samples}`}>
            {SAMPLES.map((sample) => (
              <li key={sample.key}>
                <h3>{t(sample.key)}</h3>
                <img src={sample.image} alt={t(`${sample.key}Alt`)} width="595" height="842" loading="lazy" />
                <div className="row">
                  <a href={sample.pdf} download aria-label={`${t("downloadPdf")}, ${t(sample.key)}`}>
                    {t("downloadPdf")}
                  </a>
                  <a href={sample.epub} download aria-label={`${t("downloadEpub")}, ${t(sample.key)}`}>
                    {t("downloadEpub")}
                  </a>
                </div>
              </li>
            ))}
          </ul>
        </section>
        <section className="section" aria-labelledby="cannot">
          <h2 id="cannot">{t("cannot")}</h2>
          <p>{t("cannotIntro")}</p>
          <ul>
            <li>{t("cannotSignIn")}</li>
            <li>{t("cannotPay")}</li>
            <li>{t("cannotCaptcha")}</li>
            <li>{t("cannotBlocked")}</li>
          </ul>
        </section>
      </div>
    </>
  );
}

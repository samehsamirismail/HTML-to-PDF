import { useTranslations } from "next-intl";
import type { ReactNode } from "react";
import { LocalDate } from "@/components/LocalDate/index.tsx";
import { Notice } from "@/components/Notice/index.tsx";
import { PageHeading } from "@/components/PageHeading/index.tsx";

type Props = { title: string; changed: string; intro?: ReactNode; sections: { title: string; body: ReactNode }[] };

/** S-13. Remove the draft notice once the owner has approved the texts (PRD section 14). */
export function LegalPage({ title, changed, intro, sections }: Props) {
  const t = useTranslations("legal");
  return (
    <article className="wrap column stack">
      <PageHeading>{title}</PageHeading>
      <p className="support soft">{t.rich("changed", { date: () => <LocalDate iso={changed} /> })}</p>
      <Notice kind="warning">{t("draft")}</Notice>
      {intro}
      {sections.length > 5 && (
        <nav aria-label={t("sections")}>
          <ul>
            {sections.map((section, index) => (
              <li key={section.title}>
                <a href={`#section-${index + 1}`}>{section.title}</a>
              </li>
            ))}
          </ul>
        </nav>
      )}
      {sections.map((section, index) => (
        <section key={section.title} id={`section-${index + 1}`} className="stack">
          <h2>{section.title}</h2>
          {section.body}
        </section>
      ))}
    </article>
  );
}

export function ContactLink({ address }: { address: string }) {
  return (
    <a href={`mailto:${address}`} dir="ltr">
      {address}
    </a>
  );
}

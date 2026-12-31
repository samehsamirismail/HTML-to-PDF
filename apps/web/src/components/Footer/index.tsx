import Link from "next/link";
import { useTranslations } from "next-intl";
import css from "./Footer.module.css";

/** DESIGN.md section 7.2 */
export function Footer() {
  const t = useTranslations("nav");
  const links = [["/privacy", "privacy"], ["/terms", "terms"], ["/data-deletion", "deletion"], ["/contact", "contact"], ["/copyright", "copyright"]] as const;
  return (
    <footer className={css.footer}>
      <nav className={`wrap ${css.links}`} aria-label={t("footer")}>
        {links.map(([href, key]) => (
          <Link key={href} prefetch={false} href={href}>
            {t(key)}
          </Link>
        ))}
      </nav>
    </footer>
  );
}

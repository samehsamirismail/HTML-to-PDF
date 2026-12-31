import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { env } from "@/server/env.ts";
import { viewerOfPage } from "@/server/page.ts";
import { maskedContact } from "@/server/services/sign-in.ts";
import { Icon } from "../Icon/index.tsx";
import { Menu } from "../Menu/index.tsx";
import css from "./Header.module.css";
import { NavLink } from "./NavLink.tsx";
import { SignOut } from "./SignOut.tsx";

/** DESIGN.md section 7.1 */
export async function Header() {
  const t = await getTranslations("nav");
  const viewer = await viewerOfPage();
  const admin = viewer?.user.role === "admin";
  return (
    <header className={css.header}>
      <div className={`wrap ${css.inner}`}>
        <Link prefetch={false} href={admin ? "/admin" : "/"} className={css.name}>
          {env().APP_NAME}
          {admin && ` ${t("admin")}`}
        </Link>
        {!viewer && (
          <nav className={css.end} aria-label={t("main")}>
            <NavLink href="/sign-in">{t("signIn")}</NavLink>
          </nav>
        )}
        {viewer && !admin && (
          <>
            <nav className={css.links} aria-label={t("main")}>
              <NavLink href="/convert">{t("convert")}</NavLink>
              <NavLink href="/files" label={t("files")}>
                <span className={css.wide}>{t("files")}</span>
                <span className={css.narrow}>{t("filesShort")}</span>
              </NavLink>
            </nav>
            <div className={css.end}>
              <Menu
                label={t("account")}
                heading={<span dir="auto">{viewer.user.name || maskedContact(viewer.user)}</span>}
                button={
                  <>
                    <Icon name="user" />
                    <span className={css.wide}>{t("account")}</span>
                  </>
                }
              >
                <Link prefetch={false} href="/settings">
                  {t("settings")}
                </Link>
                <SignOut />
              </Menu>
            </div>
          </>
        )}
        {admin && (
          <nav className={`${css.links} ${css.admin}`} aria-label={t("main")}>
            <NavLink href="/admin" exact>
              {t("overview")}
            </NavLink>
            <NavLink href="/admin/users">{t("users")}</NavLink>
            <NavLink href="/admin/conversions">{t("conversions")}</NavLink>
            <NavLink href="/admin/blocked-sites">{t("blockedSites")}</NavLink>
            <NavLink href="/admin/activity">{t("activity")}</NavLink>
            <SignOut to="/admin/sign-in" className={css.link} />
          </nav>
        )}
      </div>
    </header>
  );
}

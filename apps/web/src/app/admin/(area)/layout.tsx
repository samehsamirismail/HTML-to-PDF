import { getTranslations } from "next-intl/server";
import type { ReactNode } from "react";
import { SignOut } from "@/components/Header/SignOut.tsx";
import { adminPage } from "@/server/page.ts";
import css from "./admin.module.css";

/** The admin area needs a wide screen (DESIGN.md section 11). Every page below checks the admin again. */
export default async function AdminLayout({ children }: { children: ReactNode }) {
  await adminPage();
  const t = await getTranslations("nav");
  return (
    <div className="wrap column">
      <div className={css.narrow}>
        <p>{t("narrow")}</p>
        <SignOut to="/admin/sign-in" className={css.signOut} />
      </div>
      <div className={css.wide}>{children}</div>
    </div>
  );
}

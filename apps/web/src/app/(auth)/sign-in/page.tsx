import type { Metadata } from "next";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { redirect } from "next/navigation";
import { Notice } from "@/components/Notice/index.tsx";
import { PageHeading } from "@/components/PageHeading/index.tsx";
import { env, facebookEnabled } from "@/server/env.ts";
import { one, viewerOfPage, type SearchParams } from "@/server/page.ts";
import { safeNext } from "@/server/services/sign-in.ts";
import { KeptLink, OtherWays } from "../AuthParts.tsx";
import { withNext } from "../next.ts";
import { SignInForm } from "../SignInForm.tsx";

export const generateMetadata = async (): Promise<Metadata> => ({ title: (await getTranslations("auth"))("signIn") });

/** S-02, sign in */
export default async function SignIn({ searchParams }: { searchParams: SearchParams }) {
  const query = await searchParams;
  const fresh = one(query.fresh) !== undefined;
  const viewer = await viewerOfPage();
  // Someone who must prove who they are again stays here (AUTH-12).
  if (viewer && !fresh) redirect(viewer.user.role === "admin" ? "/admin" : safeNext(one(query.next)));
  const t = await getTranslations("auth");
  const next = one(query.next) && safeNext(one(query.next));
  const error = one(query.error);
  const note = fresh
    ? t("freshNeeded")
    : one(query.ended)
      ? t("ended")
      : error === "access_denied"
        ? t("facebookCancelled")
        : error === "account_not_linked"
          ? t("facebookExists")
          : error
            ? t("facebookFailed")
            : undefined;
  return (
    <div className="wrap column column--form stack">
      <PageHeading>{t("signIn")}</PageHeading>
      {one(query.changed) && <Notice kind="success">{t("passwordChanged")}</Notice>}
      {one(query.deleted) && <Notice kind="success">{t("accountDeleted")}</Notice>}
      {note ? <Notice>{note}</Notice> : <KeptLink />}
      <SignInForm next={next} />
      <OtherWays facebook={facebookEnabled()} mobile={env().MOBILE_SIGN_IN_ENABLED} next={next} />
      <p>
        {t.rich("noAccount", {
          link: (text) => (
            <Link prefetch={false} href={withNext("/sign-up", next)}>
              {text}
            </Link>
          ),
        })}
      </p>
    </div>
  );
}

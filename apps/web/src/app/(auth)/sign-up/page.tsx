import type { Metadata } from "next";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { redirect } from "next/navigation";
import { PageHeading } from "@/components/PageHeading/index.tsx";
import { env, facebookEnabled } from "@/server/env.ts";
import { one, viewerOfPage, type SearchParams } from "@/server/page.ts";
import { safeNext } from "@/server/services/sign-in.ts";
import { KeptLink, OtherWays } from "../AuthParts.tsx";
import { withNext } from "../next.ts";
import { SignUpForm } from "../SignInForm.tsx";

export const generateMetadata = async (): Promise<Metadata> => ({ title: (await getTranslations("auth"))("signUp") });

/** S-02, sign up */
export default async function SignUp({ searchParams }: { searchParams: SearchParams }) {
  const query = await searchParams;
  if (await viewerOfPage()) redirect("/convert");
  const t = await getTranslations("auth");
  const next = one(query.next) && safeNext(one(query.next));
  return (
    <div className="wrap column column--form stack">
      <PageHeading>{t("signUp")}</PageHeading>
      <KeptLink signUp />
      <SignUpForm next={next} />
      <OtherWays facebook={facebookEnabled()} mobile={env().MOBILE_SIGN_IN_ENABLED} next={next} />
      <p>
        {t.rich("haveAccount", {
          link: (text) => (
            <Link prefetch={false} href={withNext("/sign-in", next)}>
              {text}
            </Link>
          ),
        })}
      </p>
    </div>
  );
}

import type { Metadata } from "next";
import Link from "next/link";
import { env } from "@/server/env.ts";
import { ContactLink, LegalPage } from "../LegalPage.tsx";

export const metadata: Metadata = { title: "Terms" };

/** Change TERMS_VERSION with this text, so users confirm the new version (CNV-15). */
export default function Terms() {
  const { APP_NAME, CONTACT_EMAIL, CONVERSIONS_PER_DAY, FILE_RETENTION_DAYS, TERMS_VERSION } = env();
  return (
    <LegalPage
      title="Terms"
      changed="2026-12-31"
      intro={<p>These are the terms for using {APP_NAME}, version {TERMS_VERSION}.</p>}
      sections={[
        {
          title: "What you may convert",
          body: <p>Convert only public pages that you have the right to copy, for example your own pages, pages whose license allows it, or pages you may copy for personal use under the law that applies to you. You are responsible for the files you make and for what you do with them.</p>,
        },
        {
          title: "What is not allowed",
          body: (
            <ul>
              <li>Converting pages in order to break copyright or another person&apos;s privacy.</li>
              <li>Trying to reach private networks, or to get around sign-in pages, paywalls or a site&apos;s rules for automated visits.</li>
              <li>Opening several accounts to get past the limits, or using scripts to load the service heavily.</li>
            </ul>
          ),
        },
        {
          title: "Limits",
          body: <p>Each account can make {CONVERSIONS_PER_DAY} conversions in 24 hours. Files are kept for {FILE_RETENTION_DAYS} days, so save the ones you want to keep. Some pages cannot be converted, and the result can differ from the original page.</p>,
        },
        {
          title: "Suspending an account",
          body: <p>We can suspend an account that breaks these terms, and block sites whose owners ask us to.</p>,
        },
        {
          title: "Contact and law",
          body: (
            <p>
              Write to <ContactLink address={CONTACT_EMAIL} /> with questions, or see the page for <Link prefetch={false} href="/copyright">copyright complaints</Link>. [Governing law and liability, to be written by the owner&apos;s lawyer.]
            </p>
          ),
        },
      ]}
    />
  );
}

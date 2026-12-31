import type { Metadata } from "next";
import Link from "next/link";
import { env } from "@/server/env.ts";
import { ContactLink, LegalPage } from "../LegalPage.tsx";

export const metadata: Metadata = { title: "Contact" };

export default function Contact() {
  return (
    <LegalPage
      title="Contact"
      changed="2026-12-31"
      sections={[
        {
          title: "Email",
          body: (
            <p>
              Write to <ContactLink address={env().CONTACT_EMAIL} />. If a conversion failed, tell us the address you tried and roughly when.
            </p>
          ),
        },
        {
          title: "Requests about your data",
          body: (
            <p>
              See <Link prefetch={false} href="/data-deletion">data deletion</Link>, or write to the same address. We answer within 30 days.
            </p>
          ),
        },
      ]}
    />
  );
}

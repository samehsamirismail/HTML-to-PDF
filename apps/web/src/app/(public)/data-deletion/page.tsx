import type { Metadata } from "next";
import Link from "next/link";
import { env } from "@/server/env.ts";
import { ContactLink, LegalPage } from "../LegalPage.tsx";

export const metadata: Metadata = { title: "Data deletion" };

/** Facebook Login needs a public page with these steps (INT-01). */
export default function DataDeletion() {
  const settings = (
    <Link prefetch={false} href="/settings">
      Account settings
    </Link>
  );
  return (
    <LegalPage
      title="Data deletion"
      changed="2026-12-31"
      sections={[
        {
          title: "Delete your account",
          body: (
            <>
              <ol>
                <li>Sign in and open {settings}.</li>
                <li>Go to &quot;Delete account&quot; at the end of the page.</li>
                <li>Sign in again if you are asked to, then confirm.</li>
              </ol>
              <p>You are signed out at once. Your files, your list of conversions and your personal data are removed within 24 hours, and copies in backups within 30 days.</p>
            </>
          ),
        },
        { title: "Delete one file", body: <p>Open My files, choose &quot;More&quot; next to the file, then &quot;Delete&quot;.</p> },
        {
          title: "If you signed in with Facebook",
          body: <p>Deleting your account here also removes your Facebook ID from our records. You can remove the app from your Facebook settings as well.</p>,
        },
        {
          title: "If you can't sign in",
          body: (
            <p>
              Write to <ContactLink address={env().CONTACT_EMAIL} /> from the email address of the account. We answer within 30 days.
            </p>
          ),
        },
      ]}
    />
  );
}

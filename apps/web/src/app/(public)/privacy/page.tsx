import type { Metadata } from "next";
import Link from "next/link";
import { env, facebookEnabled } from "@/server/env.ts";
import { ContactLink, LegalPage } from "../LegalPage.tsx";

export const metadata: Metadata = { title: "Privacy policy" };

export default function Privacy() {
  const { APP_NAME, CONTACT_EMAIL, FILE_RETENTION_DAYS, MOBILE_SIGN_IN_ENABLED } = env();
  return (
    <LegalPage
      title="Privacy policy"
      changed="2026-12-31"
      intro={<p>This page says what {APP_NAME} stores about you, why, and for how long. The service is run by [legal name and address of the operator].</p>}
      sections={[
        {
          title: "What we store",
          body: (
            <ul>
              <li>Your name if you give one, and the way you sign in: an email address{facebookEnabled() && ", a Facebook ID"}{MOBILE_SIGN_IN_ENABLED && ", a mobile number"}. A password is stored only in a form that cannot be read back.</li>
              <li>The addresses and titles of the pages you convert, the options you chose, and the result.</li>
              <li>The PDF and EPUB files we make for you.</li>
              <li>The browser and system name of each device you are signed in on, and when it was last used.</li>
              <li>The date you accepted the terms, and which version.</li>
            </ul>
          ),
        },
        {
          title: "Why we store it",
          body: <p>We use this data to run your account, make your files, keep the service safe and stop misuse. We do not use the content you convert for anything else. There is no advertising or tracking on this site.</p>,
        },
        {
          title: "How long we keep it",
          body: (
            <ul>
              <li>Files: {FILE_RETENTION_DAYS} days, or until you delete them.</li>
              <li>Your list of conversions: until you delete an entry or your account.</li>
              <li>One-time codes: deleted within 24 hours of expiry.</li>
              <li>Technical logs: 30 days. They hold no page content.</li>
              <li>A deleted account: files and personal data are removed within 24 hours, and copies in backups within 30 days.</li>
            </ul>
          ),
        },
        {
          title: "Who else receives data",
          body: (
            <>
              <p>These companies process data for us: [hosting provider and country], [email provider]{MOBILE_SIGN_IN_ENABLED && ", [SMS provider]"}. The website you convert receives a normal page request from our server. It does not receive your name or contact details.</p>
              {facebookEnabled() && <p>If you use Facebook to sign in, Facebook learns that you signed in here. We do not keep a Facebook access token.</p>}
            </>
          ),
        },
        {
          title: "Cookies",
          body: <p>We set only the cookies that sign-in needs. They are removed when you sign out or when they expire.</p>,
        },
        {
          title: "Your rights",
          body: (
            <p>
              You can see and delete your files and account yourself. For a copy or a correction of your data, or for any other request, write to <ContactLink address={CONTACT_EMAIL} />. We answer within 30 days. The page about <Link prefetch={false} href="/data-deletion">data deletion</Link> has the steps.
            </p>
          ),
        },
      ]}
    />
  );
}

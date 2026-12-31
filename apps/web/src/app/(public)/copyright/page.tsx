import type { Metadata } from "next";
import { env } from "@/server/env.ts";
import { ContactLink, LegalPage } from "../LegalPage.tsx";

export const metadata: Metadata = { title: "Copyright complaints" };

export default function Copyright() {
  const { APP_NAME, CONTACT_EMAIL } = env();
  return (
    <LegalPage
      title="Copyright complaints"
      changed="2026-12-31"
      intro={<p>{APP_NAME} makes files from public web pages for the person who asks for them. Those files are private to that person. If you own a site and do not want it converted, tell us.</p>}
      sections={[
        {
          title: "What to send",
          body: (
            <>
              <p>
                Write to <ContactLink address={CONTACT_EMAIL} /> with:
              </p>
              <ul>
                <li>the site or page it is about</li>
                <li>how you are connected to it</li>
                <li>a way to reach you</li>
              </ul>
            </>
          ),
        },
        { title: "What we do", body: <p>We check the request and can block the whole site, so that nobody can convert it here.</p> },
        { title: "Without writing to us", body: <p>The service follows a site&apos;s robots.txt when it lists links and when it joins several pages. It does not check it when a user enters the address of one page, so write to us if you want that stopped as well.</p> },
      ]}
    />
  );
}

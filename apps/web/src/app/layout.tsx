import type { Metadata, Viewport } from "next";
import { NextIntlClientProvider } from "next-intl";
import { getTranslations } from "next-intl/server";
import type { ReactNode } from "react";
import { Footer } from "@/components/Footer/index.tsx";
import { Header } from "@/components/Header/index.tsx";
import { LOCALE } from "@/i18n.ts";
import { env } from "@/server/env.ts";
import "@/styles/tokens.css";
import "@/styles/base.css";

// Every page carries its own nonce, so none can be built ahead of time (SEC-10).
export const dynamic = "force-dynamic";

export const generateMetadata = (): Metadata => {
  const name = env().APP_NAME;
  return { title: { template: `%s, ${name}`, default: name }, icons: { icon: "/icon.svg" } };
};
export const viewport: Viewport = { themeColor: "#ffffff" };

export default async function RootLayout({ children }: { children: ReactNode }) {
  const t = await getTranslations("nav");
  return (
    <html lang={LOCALE} dir="ltr">
      <body>
        <NextIntlClientProvider>
          <a className="skip" href="#content">
            {t("skip")}
          </a>
          <Header />
          <main id="content" tabIndex={-1}>
            {children}
          </main>
          <Footer />
        </NextIntlClientProvider>
      </body>
    </html>
  );
}

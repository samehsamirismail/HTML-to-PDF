import { chromium, type Browser, type BrowserContext } from "playwright";
import { version } from "./version.ts";

export const VIEWPORT = { width: 1280, height: 900 };

/** Sites can recognize and refuse this name. The service does not hide what it is (CNV-07). */
export const ROBOTS_NAME = "HTML-to-PDF";

export function launch(proxyUrl: string): Promise<Browser> {
  return chromium.launch({
    chromiumSandbox: true,
    executablePath: process.env.CHROMIUM_PATH || undefined,
    // Without "<-loopback>" the browser would open localhost itself instead of asking the filter.
    proxy: { server: proxyUrl, bypass: "<-loopback>" },
    args: ["--force-webrtc-ip-handling-policy=disable_non_proxied_udp", "--disable-quic"],
  });
}

/** A clean profile with everything switched off that a page does not need (SEC-20). */
export async function openContext(browser: Browser): Promise<BrowserContext> {
  const engine = `Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${browser.version().split(".")[0]}.0.0.0 Safari/537.36`;
  const context = await browser.newContext({
    acceptDownloads: false,
    permissions: [],
    serviceWorkers: "block",
    viewport: VIEWPORT,
    userAgent: `${engine} ${ROBOTS_NAME}/${version}`,
  });
  context.on("page", (page) => {
    page.on("dialog", (dialog) => void dialog.dismiss().catch(() => {}));
    page.on("popup", (popup) => void popup.close().catch(() => {}));
  });
  return context;
}

/** Page scripts can replace timers and never answer, so every call into a page has a time limit. */
export async function within<T>(milliseconds: number, work: Promise<T>, late: () => Error): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  const limit = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => reject(late()), Math.max(0, milliseconds));
  });
  try {
    return await Promise.race([work, limit]);
  } finally {
    clearTimeout(timer);
    work.catch(() => {});
  }
}

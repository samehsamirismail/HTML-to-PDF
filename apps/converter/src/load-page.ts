import net from "node:net";
import { setTimeout as sleep } from "node:timers/promises";
import type { BrowserContext, Page, Response } from "playwright";
import { within } from "./browser.ts";
import { PageFailure } from "./report.ts";

const MAX_REDIRECTS = 5;
const RETRY_WAITS = [2_000, 6_000];
const REASON_HEADER = "x-egress-reason";

export type OpenPage = { page: Page; address: string };

/** Opens a page and waits until it looks finished. Retries network failures twice (CNV-11). */
export async function loadPage(context: BrowserContext, address: string, proxyUrl: string, timeoutSeconds: number): Promise<OpenPage> {
  for (let attempt = 0; ; attempt++) {
    const page = await context.newPage();
    try {
      // CNV-12: one limit covers opening and settling.
      return await within(timeoutSeconds * 1000, open(page, address, proxyUrl, timeoutSeconds * 1000), () => new PageFailure("TOO_SLOW"));
    } catch (error) {
      await page.close().catch(() => {});
      const failure = error instanceof PageFailure ? error : new PageFailure("SITE_UNREACHABLE");
      const wait = RETRY_WAITS[attempt];
      if (failure.code !== "SITE_UNREACHABLE" || wait === undefined) throw failure;
      await sleep(wait);
    }
  }
}

async function open(page: Page, address: string, proxyUrl: string, timeout: number): Promise<OpenPage> {
  const started = Date.now();
  let failedAt = address;
  page.on("requestfailed", (request) => {
    if (request.isNavigationRequest() && request.frame() === page.mainFrame()) failedAt = request.url();
  });
  // The browser hides an error answer without a body, so keep the last answer.
  let answer: Response | undefined;
  page.on("response", (response) => {
    if (response.request().isNavigationRequest() && response.frame() === page.mainFrame()) answer = response;
  });
  let download = false;
  page.on("download", () => (download = true));

  let response: Response | null;
  try {
    response = await page.goto(address, { waitUntil: "domcontentloaded", timeout });
  } catch (error) {
    const message = (error as Error).message;
    if (/ERR_HTTP_RESPONSE_CODE_FAILURE/.test(message) && answer) await refuse(answer);
    if (download || /Download is starting/i.test(message)) throw new PageFailure("NOT_A_WEB_PAGE");
    if (/ERR_TOO_MANY_REDIRECTS/.test(message)) throw new PageFailure("SITE_UNREACHABLE");
    if ((error as Error).name === "TimeoutError") throw new PageFailure("TOO_SLOW");
    if (/ERR_TUNNEL_CONNECTION_FAILED/.test(message)) throw new PageFailure(await tunnelFailure(failedAt, proxyUrl));
    if (/ERR_UNSAFE_PORT|ERR_UNKNOWN_URL_SCHEME|ERR_DISALLOWED_URL_SCHEME/.test(message)) throw new PageFailure("ADDRESS_NOT_ALLOWED");
    throw new PageFailure("SITE_UNREACHABLE");
  }
  if (!response) throw new PageFailure("SITE_UNREACHABLE");
  await refuse(response);
  await settle(page, Math.min(30_000, timeout - (Date.now() - started) - 2_000));
  await refuseWalls(page);

  const final = new URL(page.url());
  if (!/^https?:$/.test(final.protocol)) throw new PageFailure("ADDRESS_NOT_ALLOWED");
  final.hash = "";
  return { page, address: final.href };
}

/** Architecture 5.3: turns an answer that is not a usable page into a reason. */
async function refuse(response: Response): Promise<void> {
  let redirects = 0;
  for (let from = response.request().redirectedFrom(); from; from = from.redirectedFrom()) redirects++;
  if (redirects > MAX_REDIRECTS) throw new PageFailure("SITE_UNREACHABLE");

  const headers = await response.allHeaders();
  if (headers[REASON_HEADER]) throw new PageFailure(headers[REASON_HEADER] === "refused" ? "ADDRESS_NOT_ALLOWED" : "SITE_UNREACHABLE");
  const status = response.status();
  if (status === 404 || status === 410) throw new PageFailure("PAGE_NOT_FOUND");
  if (status === 401 || status === 402 || status === 407) throw new PageFailure("SIGN_IN_REQUIRED");
  if (status === 403 || status === 429 || status === 451 || headers["cf-mitigated"]) throw new PageFailure("ACCESS_BLOCKED");
  if (status >= 500) throw new PageFailure("SITE_UNREACHABLE");
  if (status >= 400) throw new PageFailure("PAGE_NOT_FOUND");
  const type = headers["content-type"] ?? "text/html";
  if (!/^(text\/html|application\/xhtml\+xml)\b/i.test(type)) throw new PageFailure("NOT_A_WEB_PAGE");
}

/** The browser hides why a tunnel failed, so ask the filter directly. */
function tunnelFailure(address: string, proxyUrl: string): Promise<"ADDRESS_NOT_ALLOWED" | "SITE_UNREACHABLE"> {
  const target = new URL(address);
  const proxy = new URL(proxyUrl);
  return new Promise((resolve) => {
    const socket = net.connect({ host: proxy.hostname, port: Number(proxy.port), timeout: 20_000 });
    const done = (refused: boolean) => {
      socket.destroy();
      resolve(refused ? "ADDRESS_NOT_ALLOWED" : "SITE_UNREACHABLE");
    };
    socket.on("connect", () => {
      const host = `${target.hostname}:${target.port || 443}`;
      socket.write(`CONNECT ${host} HTTP/1.1\r\nHost: ${host}\r\n\r\n`);
    });
    socket.on("data", (data) => done(/^HTTP\/1\.1 403/.test(data.toString("latin1"))));
    socket.on("timeout", () => done(false));
    socket.on("error", () => done(false));
    socket.on("close", () => done(false));
  });
}

/** CNV-05: scrolls through the page so late images load, then waits for them. */
async function settle(page: Page, budget: number): Promise<void> {
  const end = Date.now() + budget;
  const left = (most: number) => Math.max(1, Math.min(most, end - Date.now()));
  const quiet = (most: number) => page.waitForLoadState("networkidle", { timeout: left(most) }).catch(() => {});
  await page.waitForLoadState("load", { timeout: left(15_000) }).catch(() => {});
  await quiet(5_000);
  await page.evaluate(() => {
    for (const image of document.querySelectorAll("img[loading=lazy]")) (image as HTMLImageElement).loading = "eager";
  });
  // Pages that never end stop here: 60 screens is about 50 printed pages.
  for (let screen = 1; screen <= 60 && Date.now() < end; screen++) {
    const more = await page.evaluate((index) => {
      const top = index * innerHeight * 0.9;
      scrollTo(0, top);
      return top < document.documentElement.scrollHeight;
    }, screen);
    if (!more) break;
    await sleep(60);
  }
  await page.evaluate(() => scrollTo(0, 0));
  await quiet(4_000);
  while (Date.now() < end) {
    const waiting = await page.evaluate(() => [...document.images].some((image) => image.src && !image.complete));
    if (!waiting) break;
    await sleep(200);
  }
}

/** Sign-in walls and robot checks that answer like a normal page. Some will be missed. */
async function refuseWalls(page: Page): Promise<void> {
  const seen = await page.evaluate(() => {
    const visible = (selector: string) => [...document.querySelectorAll(selector)].some((element) => element.getClientRects().length > 0);
    return {
      text: (document.body?.innerText ?? "").trim().length,
      title: document.title,
      password: visible("input[type=password]"),
      puzzle: visible("iframe[src*='captcha'], iframe[src*='challenges.cloudflare.com'], #challenge-form, #challenge-running, .g-recaptcha, .h-captcha"),
    };
  });
  if (seen.text < 1500 && (seen.puzzle || /^(just a moment|attention required|access denied|are you a robot)/i.test(seen.title))) {
    throw new PageFailure("ACCESS_BLOCKED");
  }
  if (seen.text < 600 && seen.password) throw new PageFailure("SIGN_IN_REQUIRED");
}

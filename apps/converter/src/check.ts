import type { CheckJob, CheckResult } from "@app/shared";
import { pageKey } from "@app/shared";
import type { BrowserContext } from "playwright";
import { within } from "./browser.ts";
import { readTitle } from "./capture.ts";
import { loadPage } from "./load-page.ts";
import { PageFailure } from "./report.ts";
import { readRobots } from "./robots.ts";
import { directionOf, languageOf, oneLine } from "./text.ts";

const MAX_LINKS = 500;

/** URL-03, MUL-01. */
export async function checkAddress(context: BrowserContext, job: CheckJob, proxyUrl: string): Promise<CheckResult> {
  const { page, address } = await loadPage(context, job.address, proxyUrl, job.pageTimeoutSeconds);
  const read = page.evaluate(() => ({
    lang: document.documentElement.lang,
    dir: getComputedStyle(document.body).direction,
    text: document.body.innerText.slice(0, 20_000),
    links: [...document.querySelectorAll("a[href]")].slice(0, 5000).map((link) => ({
      address: (link as HTMLAnchorElement).href,
      text: (link.textContent || link.getAttribute("aria-label") || "").slice(0, 400),
    })),
  }));
  const late = () => new PageFailure("TOO_SLOW");
  const found = await within(10_000, read, late);
  const title = await within(5_000, page.evaluate(readTitle), late);

  const host = new URL(address).hostname;
  const allowed = await readRobots(context, address);
  const seen = new Set([pageKey(address)]);
  const links: CheckResult["links"] = [];
  for (const link of found.links) {
    if (links.length === MAX_LINKS) break;
    const url = URL.parse(String(link.address));
    if (!url || !/^https?:$/.test(url.protocol) || url.hostname !== host || url.port || url.username) continue;
    url.hash = "";
    const key = pageKey(url.href);
    if (seen.has(key) || url.href.length > 2000 || /\.(pdf|zip|jpe?g|png|gif|webp|svg|mp[34]|docx?|xlsx?|pptx?|epub|exe|dmg)$/i.test(url.pathname)) continue;
    seen.add(key);
    if (allowed(url.href)) links.push({ address: url.href, text: oneLine(String(link.text)) });
  }
  const dir = directionOf(String(found.text), found.dir);
  return { finalAddress: address, title: oneLine(String(title)), lang: languageOf(String(found.lang), String(found.text), dir), dir, links };
}

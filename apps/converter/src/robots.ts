import type { BrowserContext } from "playwright";
import robotsParser from "robots-parser";
import { ROBOTS_NAME } from "./browser.ts";

/** D-12: reads the site's robots.txt once. A missing or broken file allows everything. */
export async function readRobots(context: BrowserContext, address: string): Promise<(url: string) => boolean> {
  const location = new URL("/robots.txt", address).href;
  let text = "";
  try {
    const response = await context.request.get(location, { timeout: 10_000, maxRedirects: 5 });
    if (response.ok()) text = (await response.text()).slice(0, 500_000);
  } catch {
    // Treated as missing.
  }
  // The package is CommonJS, and its types describe a default export that it does not have.
  const parse = robotsParser as unknown as (url: string, body: string) => { isDisallowed(url: string, agent?: string): boolean | undefined };
  const rules = parse(location, text);
  return (url) => rules.isDisallowed(url, ROBOTS_NAME) !== true;
}

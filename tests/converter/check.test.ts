import type { CheckJob } from "@app/shared";
import { afterAll, beforeAll, expect, test } from "vitest";
import { openContext } from "../../apps/converter/src/browser.ts";
import { checkAddress } from "../../apps/converter/src/check.ts";
import { start } from "../support/converter.ts";

let kit: Awaited<ReturnType<typeof start>>;
beforeAll(async () => void (kit = await start()));
afterAll(() => kit.stop());

async function check(address: string, pageTimeoutSeconds = 60) {
  const context = await openContext(kit.browser);
  try {
    return await checkAddress(context, { kind: "check", address, pageTimeoutSeconds } as CheckJob, kit.site.proxyUrl);
  } finally {
    await context.close();
  }
}

test("URL-03, MUL-01, D-12: title, language, final address and links on the same host", async () => {
  const found = await check("http://samples.test/redirect/2");
  expect(found).toMatchObject({ finalAddress: "http://samples.test/article.html", title: "How paper sizes work", lang: "en", dir: "ltr" });
  const home = await check("http://samples.test/index.html");
  const addresses = home.links.map((link) => link.address);
  expect(addresses).toContain("http://samples.test/article.html");
  expect(new Set(addresses).size).toBe(addresses.length);
  expect(addresses.some((address) => /example\.org|private|#|index\.html/.test(address))).toBe(false);
  expect(await check("http://samples.test/arabic.html")).toMatchObject({ lang: "ar", dir: "rtl" });
});

test.concurrent.for([
  ["status/404", "PAGE_NOT_FOUND"],
  ["status/410", "PAGE_NOT_FOUND"],
  ["status/401", "SIGN_IN_REQUIRED"],
  ["status/403", "ACCESS_BLOCKED"],
  ["status/429", "ACCESS_BLOCKED"],
  ["status/500", "SITE_UNREACHABLE"],
  ["sign-in.html", "SIGN_IN_REQUIRED"],
  ["file.pdf", "NOT_A_WEB_PAGE"],
  ["download", "NOT_A_WEB_PAGE"],
  ["images/late.png", "NOT_A_WEB_PAGE"],
  ["redirect/6", "SITE_UNREACHABLE"],
  ["to-private", "ADDRESS_NOT_ALLOWED"],
] as const)("URL-04: %s gives %s", async ([path, code], { expect }) => {
  await expect(check(`http://samples.test/${path}`)).rejects.toMatchObject({ code });
});

test.concurrent.for(["http://127.0.0.1/", "http://2130706433/", "http://[::1]/", "http://169.254.169.254/latest/", "https://10.0.0.1/", "https://localhost/", "http://app.test/"])(
  "SEC-18: %s is refused",
  async (address, { expect }) => {
    await expect(check(address)).rejects.toMatchObject({ code: "ADDRESS_NOT_ALLOWED" });
  },
);

test("CNV-11: a network failure is tried again twice", async () => {
  expect(await check("http://samples.test/flaky.html")).toMatchObject({ title: "How paper sizes work" });
});

test("CNV-12: a page that never answers is stopped", async () => {
  await expect(check("http://samples.test/slow.html", 3)).rejects.toMatchObject({ code: "TOO_SLOW" });
});

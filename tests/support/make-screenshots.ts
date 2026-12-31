// Takes the screenshots in README.md from the running local stack:
//   docker compose up -d && node tests/support/make-screenshots.ts
import path from "node:path";
import { chromium, type Page } from "@playwright/test";
import { checkPage, createAdmin, PASSWORD, SAMPLES, signUp } from "../e2e/support.ts";

const baseURL = process.env.BASE_URL ?? "http://localhost:3000";
const target = path.resolve(import.meta.dirname, "../../docs/images");
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
const open = async (width: number, height: number) =>
  (await browser.newContext({ baseURL, viewport: { width, height }, deviceScaleFactor: 2, timezoneId: "Asia/Riyadh", extraHTTPHeaders: { "x-forwarded-for": `198.51.100.${width % 250}` } })).newPage();
const shoot = async (page: Page, name: string) => {
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  await page.waitForTimeout(700); // The sheet's lines fade in.
  await page.screenshot({ path: path.join(target, `${name}.png`) });
};
const convert = async (page: Page, file: string, title: string, format: RegExp) => {
  await page.goto("/convert");
  await checkPage(page, `${SAMPLES}/${file}`, title);
  await page.getByRole("radio", { name: format }).check();
  const rights = page.getByLabel("I have the right to convert this content.");
  if (await rights.count()) await rights.check();
};
const start = async (page: Page) => {
  await page.getByRole("button", { name: /^Convert to/ }).click();
  await page.getByRole("button", { name: /^Download/ }).first().waitFor({ timeout: 60_000 });
};

const page = await open(1280, 800);
await page.goto("/");
await shoot(page, "home");
await signUp(page);
await convert(page, "article.html", "How paper sizes work", /^PDF and EPUB/);
await shoot(page, "convert");
await start(page);
await shoot(page, "result");
await convert(page, "arabic.html", "كيف تعمل مقاسات الورق", /^PDF For/);
await page.getByRole("radio", { name: "Several pages from this site" }).check();
await page.getByRole("heading", { name: /^Pages in your file/ }).scrollIntoViewIfNeeded();
await page.getByRole("checkbox").first().check();
await page.mouse.wheel(0, 260);
await shoot(page, "several-pages");
await start(page);
await convert(page, "tables.html", "Tables of paper sizes", /^EPUB/);
await start(page);
await page.goto("/files");
await shoot(page, "my-files");

const phone = await open(390, 844);
await signUp(phone);
await convert(phone, "article.html", "How paper sizes work", /^PDF For/);
await phone.evaluate(() => scrollTo(0, 0));
await shoot(phone, "phone");

const admin = createAdmin();
const office = await open(1281, 800);
await office.goto("/admin/sign-in");
await office.getByLabel("Email address").fill(admin.email);
await office.getByLabel("Password", { exact: true }).fill(PASSWORD);
await office.getByRole("button", { name: "Sign in" }).click();
await office.getByLabel("6-digit code").fill(await admin.code());
await office.getByRole("button", { name: "Confirm code" }).click();
await office.getByRole("heading", { level: 1, name: "Overview" }).waitFor();
await shoot(office, "admin");
await browser.close();

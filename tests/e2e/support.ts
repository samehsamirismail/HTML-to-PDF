import { execFileSync } from "node:child_process";
import { randomInt, randomUUID } from "node:crypto";
import AxeBuilder from "@axe-core/playwright";
import { base32 } from "@better-auth/utils/base32";
import { createOTP } from "@better-auth/utils/otp";
import { test as base, expect, type Page } from "@playwright/test";

export { expect };
export const PASSWORD = "seven quiet lanterns by the river";
export const SAMPLES = "http://samples.test";
const MAIL = process.env.MAIL_URL ?? "http://localhost:8025";
export const newEmail = () => `u${randomUUID().slice(0, 12)}@example.com`;

/** Each test comes from its own address, so limits per address do not mix. Console errors fail the test. */
export const test = base.extend<{ noErrors: void }>({
  extraHTTPHeaders: async ({}, use) => use({ "x-forwarded-for": `198.51.${randomInt(0, 255)}.${randomInt(1, 255)}` }),
  noErrors: [
    async ({ page }, use) => {
      const errors: string[] = [];
      page.on("pageerror", (error) => errors.push(error.message));
      page.on("console", (message) => {
        // The browser logs every 4xx answer. Tests that expect one check the screen instead.
        if (message.type() === "error" && !/Failed to load resource/.test(message.text())) errors.push(message.text());
      });
      await use();
      expect(errors).toEqual([]);
    },
    { auto: true },
  ],
});

/** The newest code sent to an address, from the mail catcher. */
export async function codeFor(to: string, after = 0): Promise<string> {
  let code = "";
  await expect
    .poll(async () => {
      const found = (await (await fetch(`${MAIL}/api/v1/search?query=${encodeURIComponent(`to:"${to}"`)}`)).json()) as { messages: { ID: string }[] };
      if (found.messages.length <= after) return "";
      const message = (await (await fetch(`${MAIL}/api/v1/message/${found.messages[0]!.ID}`)).json()) as { Text: string };
      return (code = /\b\d{6}\b/.exec(message.Text)?.[0] ?? "");
    })
    .not.toBe("");
  return code;
}

export async function signUp(page: Page, email = newEmail()): Promise<string> {
  await page.goto("/sign-up");
  await fillSignUp(page, email);
  return email;
}

export async function fillSignUp(page: Page, email: string): Promise<void> {
  await page.getByLabel("Email address").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(PASSWORD);
  await page.getByRole("button", { name: "Create an account" }).click();
  await page.getByLabel("6-digit code").fill(await codeFor(email));
  await page.getByRole("button", { name: "Confirm code" }).click();
  await page.waitForURL("**/convert");
}

export async function checkPage(page: Page, address: string, title: string): Promise<void> {
  await page.getByLabel("Web address").fill(address);
  await page.getByRole("button", { name: "Check page" }).click();
  await expect(page.getByRole("heading", { level: 2, name: title })).toBeVisible({ timeout: 30_000 });
}

/** Creates an admin with the operator's command and returns a function for authenticator codes. */
export function createAdmin(): { email: string; code: () => Promise<string> } {
  const email = newEmail();
  const output = execFileSync("docker", ["compose", "run", "--rm", "-T", "setup", "npm", "run", "admin:create", "--", email], { input: `${PASSWORD}\n`, encoding: "utf8", stdio: ["pipe", "pipe", "ignore"] });
  const secret = new TextDecoder().decode(base32.decode(/Setup key: (\S+)/.exec(output)![1]!));
  return { email, code: () => createOTP(secret, { digits: 6, period: 30 }).totp() };
}

/** WCAG 2.2 AA, as far as a tool can check it (NFR-07). */
export async function expectAccessible(page: Page): Promise<void> {
  // Next.js swaps the title a few milliseconds after the page, so this check waits for it. It stands in for axe's own title rule.
  await expect(page).toHaveTitle(/\S/);
  const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa", "best-practice"]).disableRules(["document-title"]).analyze();
  expect(violations.map(({ id, nodes }) => `${id}: ${nodes.map((node) => node.target.join(" ")).join(", ")}`)).toEqual([]);
}

/** Nothing may scroll sideways at any width (DESIGN.md section 11). */
export async function expectNoSidewaysScroll(page: Page): Promise<void> {
  for (const width of [320, 390, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 800 });
    const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(over, `${page.url()} at ${width} px`).toBeLessThanOrEqual(0);
  }
  await page.setViewportSize({ width: 1280, height: 800 });
}

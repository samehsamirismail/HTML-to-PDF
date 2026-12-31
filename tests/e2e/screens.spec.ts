import type { Page } from "@playwright/test";
import { checkPage, expect, expectAccessible, expectNoSidewaysScroll, SAMPLES, signUp, test } from "./support.ts";

async function review(page: Page) {
  await expectAccessible(page);
  await expectNoSidewaysScroll(page);
  // OUT-08: the interface is ready for Arabic, so it must also hold from right to left.
  await page.evaluate(() => (document.documentElement.dir = "rtl"));
  await expectNoSidewaysScroll(page);
}

for (const path of ["/", "/sign-in", "/sign-up", "/mobile", "/forgot-password", "/admin/sign-in", "/privacy", "/terms", "/data-deletion", "/contact", "/copyright", "/no-such-page"]) {
  test(`NFR-06 NFR-07 ${path} is accessible and fits every width`, async ({ page }) => {
    await page.goto(path);
    await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1);
    await review(page);
  });
}

test("NFR-06 NFR-07 the screens of a signed-in user are accessible and fit every width", async ({ page }) => {
  await signUp(page);
  await review(page);
  await page.goto("/files");
  await review(page);
  await page.goto("/settings");
  await review(page);
  await page.goto("/convert");
  await checkPage(page, `${SAMPLES}/article.html`, "How paper sizes work");
  await page.getByRole("radio", { name: "Several pages from this site" }).check();
  await page.getByText("More options").click();
  await page.getByLabel("I have the right to convert this content.").check();
  await review(page);
  await page.evaluate(() => (document.documentElement.dir = "ltr"));
  await page.getByRole("button", { name: "Convert to PDF" }).click();
  await page.waitForURL("**/conversions/*");
  await review(page);
  await expect(page.getByRole("button", { name: /Download PDF/ })).toBeVisible({ timeout: 60_000 });
  await review(page);
  await page.goto("/files");
  await review(page);
});

test("NFR-06 the keyboard reaches the content first and the sign-in form in order", async ({ page }) => {
  await page.goto("/sign-in");
  await page.keyboard.press("Tab");
  await expect(page.getByRole("link", { name: "Skip to content" })).toBeFocused();
  await page.keyboard.press("Enter");
  await page.keyboard.press("Tab");
  await expect(page.getByLabel("Email address")).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(page.getByLabel("Password", { exact: true })).toBeFocused();
});

test("SEC-10 pages send the security headers", async ({ request }) => {
  const { headers } = { headers: (await request.get("/")).headers() };
  expect(headers["content-security-policy"]).toMatch(/script-src 'self' 'nonce-[^']+' 'strict-dynamic';/);
  expect(headers["content-security-policy"]).toContain("frame-ancestors 'none'");
  expect(headers["x-content-type-options"]).toBe("nosniff");
  expect(headers["strict-transport-security"]).toContain("max-age=31536000");
  expect(headers["x-powered-by"]).toBeUndefined();
});

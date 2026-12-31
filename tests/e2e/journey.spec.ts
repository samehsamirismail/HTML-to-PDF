import { readFile } from "node:fs/promises";
import { PDFDocument } from "@cantoo/pdf-lib";
import { checkPage, expect, fillSignUp, newEmail, SAMPLES, signUp, test } from "./support.ts";

test("US-01 US-05 US-06 US-11 US-12 FIL-05 a visitor converts a page to PDF and EPUB and finds it in My files", async ({ page }) => {
  await page.goto("/");
  await page.getByLabel("Web address").fill(`${SAMPLES}/article.html`);
  await page.getByRole("button", { name: "Convert page" }).click();
  await page.waitForURL("**/sign-up*");
  await expect(page.getByText("We've kept your link")).toBeVisible();
  await fillSignUp(page, newEmail());

  // The kept address is checked without another press.
  await expect(page.getByRole("heading", { level: 2, name: "How paper sizes work" })).toBeVisible({ timeout: 30_000 });
  await page.getByRole("radio", { name: /^PDF and EPUB/ }).check();
  await page.getByRole("button", { name: "Convert to PDF and EPUB" }).click();
  await expect(page.getByText("Confirm that you have the right")).toBeVisible();
  await page.getByLabel("I have the right to convert this content.").check();
  await page.getByRole("button", { name: "Convert to PDF and EPUB" }).click();
  await page.waitForURL("**/conversions/*");

  const heading = page.getByRole("heading", { level: 1, name: "Your files are ready" });
  await expect(heading).toBeVisible({ timeout: 60_000 });
  await expect(heading).toBeFocused();
  const [pdf] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: /Download PDF/ }).click()]);
  expect(pdf.suggestedFilename()).toBe("How paper sizes work.pdf");
  expect((await PDFDocument.load(await readFile(await pdf.path()))).getTitle()).toBe("How paper sizes work");
  const [epub] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: /Download EPUB/ }).click()]);
  expect(epub.suggestedFilename()).toBe("How paper sizes work.epub");

  await page.getByRole("link", { name: "My files" }).click();
  const row = page.getByRole("row", { name: /How paper sizes work/ });
  await expect(row).toContainText("Ready");
  await page.getByLabel("Search by title or address").fill("no such file");
  await expect(page.getByText("No files match")).toBeVisible();
  await page.getByRole("button", { name: "Clear filters" }).click();
  await expect(row).toBeVisible();

  await row.getByRole("button", { name: /More/ }).click();
  await page.getByRole("button", { name: "Delete", exact: true }).click();
  await expect(page.getByRole("button", { name: "Keep file" })).toBeFocused();
  await page.getByRole("button", { name: "Delete file" }).click();
  await expect(page.getByText("You have no files yet")).toBeVisible();
});

test("US-07 MUL-03 several pages become one book, and one missing page does not stop it", async ({ page }) => {
  await signUp(page);
  await checkPage(page, `${SAMPLES}/article.html`, "How paper sizes work");
  await page.getByRole("radio", { name: "Several pages from this site" }).check();
  await page.getByLabel("العربية").check();
  await page.getByRole("button", { name: "Add another page" }).click();
  await page.getByLabel("Address of a page on samples.test").fill(`${SAMPLES}/missing.html`);
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { name: "Pages in your file (3 of 25)" })).toBeVisible();
  await page.getByRole("button", { name: "Move up: العربية" }).click();
  await expect(page.getByRole("listitem").filter({ hasText: "/arabic.html" }).first()).toContainText("1");
  await page.getByLabel("I have the right to convert this content.").check();
  await page.getByRole("button", { name: "Convert to PDF" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Your file is ready" })).toBeVisible({ timeout: 60_000 });
  await expect(page.getByRole("listitem").filter({ hasText: "missing.html" })).toContainText("The site says this page doesn't exist");
});

test("URL-04 US-10 problems are explained where they happen", async ({ page }) => {
  await signUp(page);
  const address = page.getByLabel("Web address");
  const check = page.getByRole("button", { name: "Check page" });
  await check.click();
  await expect(address).toBeFocused();
  await expect(page.getByText("Enter a web address.")).toBeVisible();
  await address.fill("http://localhost/");
  await check.click();
  await expect(address).toHaveAttribute("aria-invalid", "true");
  await address.fill(`${SAMPLES}/nothing-here.html`);
  await check.click();
  await expect(page.getByRole("alert").filter({ hasText: "The site says this page doesn't exist" })).toBeVisible({ timeout: 30_000 });
  await address.fill(`${SAMPLES}/sign-in.html`);
  await check.click();
  await expect(page.getByRole("alert").filter({ hasText: /sign.in/i })).toBeVisible({ timeout: 30_000 });
});

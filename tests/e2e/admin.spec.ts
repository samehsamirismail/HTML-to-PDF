import { createAdmin, expect, expectAccessible, PASSWORD, signUp, test } from "./support.ts";

test("US-13 ADM-01 ADM-02 ADM-04 ADM-05 ADM-06 an admin signs in with two steps, suspends a user and blocks a site", async ({ page, browser, extraHTTPHeaders }) => {
  const admin = createAdmin();
  await page.goto("/admin");
  await page.waitForURL("**/admin/sign-in");
  await page.getByLabel("Email address").fill(admin.email);
  await page.getByLabel("Password", { exact: true }).fill(PASSWORD);
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.waitForURL("**/admin/code");
  await page.getByLabel("6-digit code").fill(await admin.code());
  await page.getByRole("button", { name: "Confirm code" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Overview" })).toBeVisible();
  await expectAccessible(page);

  // Contacts are masked, so the first letter tells this user from those of other tests.
  const other = await browser.newContext({ extraHTTPHeaders: { ...extraHTTPHeaders, "x-forwarded-for": "198.51.100.77" } });
  const userPage = await other.newPage();
  await signUp(userPage, `z${Date.now()}@example.com`);
  await userPage.goto("/admin");
  await expect(userPage.getByRole("heading", { name: "We can't find that page" })).toBeVisible();

  await page.getByRole("link", { name: "Users" }).click();
  await page.getByRole("button", { name: /^Suspend z/ }).first().click();
  await page.getByRole("button", { name: "Suspend user" }).click();
  await expect(page.getByText("User suspended.")).toBeVisible();
  await page.getByRole("button", { name: /^Restore z/ }).first().click();
  await expect(page.getByText("User restored.")).toBeVisible();
  await expectAccessible(page);
  await other.close();

  await page.getByRole("link", { name: "Conversions" }).click();
  await page.getByLabel("Status").selectOption("failed");
  await expect(page).toHaveURL(/status=failed/);
  await expect(page.getByText("are private and aren't shown here")).toBeVisible();
  await expectAccessible(page);

  const site = `blocked-${Date.now()}.example`;
  await page.getByRole("link", { name: "Blocked sites" }).click();
  await page.getByLabel("Site").fill(site);
  await page.getByLabel("Reason").fill("The owner asked us to");
  await page.getByRole("button", { name: "Block site" }).click();
  await expect(page.getByText("Site blocked.")).toBeVisible();
  await expectAccessible(page);
  await page.getByRole("button", { name: `Remove ${site}` }).click();
  await expect(page.getByText("Site removed.")).toBeVisible();

  await page.getByRole("link", { name: "Activity log" }).click();
  await expect(page.getByRole("row", { name: new RegExp(`Removed a blocked site ${site}`) })).toBeVisible();
  await expect(page.getByRole("row", { name: /Suspended a user/ }).first()).toBeVisible();
  await expectAccessible(page);

  await page.setViewportSize({ width: 600, height: 800 });
  await expect(page.getByText("Open the admin area on a wider screen")).toBeVisible();
});

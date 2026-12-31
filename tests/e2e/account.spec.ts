import { randomInt } from "node:crypto";
import { codeFor, expect, PASSWORD, signUp, test } from "./support.ts";

const NEW_PASSWORD = "eleven brass kettles on the roof";

test("US-02 AUTH-07 AUTH-12 a user changes the name and password, resets it and deletes the account", async ({ page }) => {
  const email = await signUp(page);
  await page.goto("/settings");
  await page.getByRole("textbox", { name: "Name" }).fill("Noor");
  await page.getByRole("button", { name: "Save name" }).click();
  await expect(page.getByText("Name saved.")).toBeVisible();
  await page.getByRole("button", { name: "Account", exact: true }).click();
  await expect(page.getByText("Noor", { exact: true })).toBeVisible();
  await page.keyboard.press("Escape");

  await page.getByLabel("Current password").fill("not the right password");
  await page.getByLabel("New password").fill(NEW_PASSWORD);
  await page.getByRole("button", { name: "Change password" }).click();
  await expect(page.getByText("This isn't your current password.")).toBeVisible();
  await page.getByLabel("Current password").fill(PASSWORD);
  await page.getByRole("button", { name: "Change password" }).click();
  await expect(page.getByText("Password changed.")).toBeVisible();

  await page.getByRole("button", { name: "Sign out of all devices" }).click();
  await page.waitForURL("**/");
  await page.goto("/forgot-password");
  await page.getByLabel("Email address").fill(email);
  await page.getByRole("button", { name: "Send code" }).click();
  await page.getByLabel("6-digit code").fill(await codeFor(email, 1));
  await page.getByLabel("New password").fill(PASSWORD);
  await page.getByRole("button", { name: "Save new password" }).click();
  await expect(page.getByText("Password changed. Sign in with the new one.")).toBeVisible();
  await page.getByLabel("Email address").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(PASSWORD);
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.waitForURL("**/convert");

  await page.goto("/settings");
  await page.getByRole("button", { name: "Delete account" }).click();
  await expect(page.getByRole("button", { name: "Keep account" })).toBeFocused();
  await page.getByRole("dialog").getByRole("button", { name: "Delete account" }).click();
  await expect(page.getByText("Your account is closed.")).toBeVisible();
  await page.goto("/files");
  await expect(page).toHaveURL(/sign-in/);
});

test("US-04 AUTH-04 AUTH-10 a user signs in with a mobile number and adds an email address", async ({ page }) => {
  const local = `5${randomInt(10_000_000, 99_999_999)}`;
  await page.goto("/sign-in");
  await page.getByRole("link", { name: "Continue with a mobile number" }).click();
  await page.getByLabel("Mobile number").fill(local);
  await page.getByRole("button", { name: "Send code" }).click();
  await page.getByLabel("6-digit code").fill(await codeFor(`966${local}@sms.example`));
  await page.getByRole("button", { name: "Confirm code" }).click();
  await page.waitForURL("**/convert");

  await page.goto("/settings");
  await expect(page.getByText("This is your only way to sign in.")).toBeVisible();
  await page.getByRole("button", { name: "Add email" }).click();
  const email = `m${local}@example.com`;
  await page.getByLabel("Email address").fill(email);
  await page.getByRole("button", { name: "Send code" }).click();
  await page.getByLabel("6-digit code").fill(await codeFor(email));
  await page.getByLabel("Password", { exact: true }).fill(PASSWORD);
  await page.getByRole("button", { name: "Confirm", exact: true }).click();
  await expect(page.getByText("Email added.")).toBeVisible();
  await page.getByRole("button", { name: "Remove mobile number" }).click();
  await expect(page.getByText("Mobile number removed.")).toBeVisible();
});

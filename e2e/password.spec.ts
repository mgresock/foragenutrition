import { createHash } from "node:crypto";
import { test, expect, type Page } from "@playwright/test";

const LEAKED = "password123", SAFE = "moss-kettle-orbit-91";
const MESSAGE = /has appeared in a data breach/;

// Stands in for Have I Been Pwned and records what the page sends to it.
async function stubLookup(page: Page, status = 200) {
  const asked: string[] = [];
  await page.route("https://api.pwnedpasswords.com/**", (route) => {
    asked.push(route.request().url() + (route.request().postData() ?? ""));
    const hash = createHash("sha1").update(LEAKED).digest("hex").toUpperCase();
    const safe = createHash("sha1").update(SAFE).digest("hex").toUpperCase();
    return route.fulfill({
      status, headers: { "access-control-allow-origin": "*" },
      // A count of 0 is padding, not a leak.
      body: `${"0".repeat(35)}:3\r\n${hash.slice(5)}:2254650\r\n${safe.slice(5)}:0\r\n`,
    });
  });
  return asked;
}

async function stubSignUp(page: Page) {
  const sent: string[] = [];
  await page.route("**/auth/v1/signup**", (route) => {
    sent.push(route.request().url());
    return route.fulfill({ status: 200, headers: { "access-control-allow-origin": "*" }, json: { id: "00000000-0000-4000-8000-000000000001", email: "new@example.com", identities: [] } });
  });
  return sent;
}

async function fillSignUp(page: Page, password: string) {
  await page.getByPlaceholder("you@example.com").fill("new@example.com");
  await page.locator('input[type="password"]').nth(0).fill(password);
  await page.locator('input[type="password"]').nth(1).fill(password);
  await page.locator('button[type="submit"]').click();
}

async function openSignUp(page: Page) {
  await page.goto("/");
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await page.getByRole("button", { name: "Sign Up", exact: true }).click();
}

test("sign-up refuses a leaked password and accepts a safe one", async ({ page }) => {
  const asked = await stubLookup(page), sent = await stubSignUp(page);
  await openSignUp(page);

  await fillSignUp(page, "short12");
  expect(asked).toHaveLength(0);
  expect(sent).toHaveLength(0);

  await fillSignUp(page, LEAKED);
  await expect(page.getByText(MESSAGE)).toBeVisible();
  expect(sent).toHaveLength(0);
  // Only five characters of the hash leave the browser.
  expect(asked).toHaveLength(1);
  expect(asked[0]).toMatch(/\/range\/[0-9A-F]{5}$/);
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/leaked.png` });

  await fillSignUp(page, SAFE);
  await expect.poll(() => sent.length).toBe(1);
  await expect(page.getByText(MESSAGE)).toHaveCount(0);
});

test("sign-up still works when the lookup is down", async ({ page }) => {
  const asked = await stubLookup(page, 503), sent = await stubSignUp(page);
  await openSignUp(page);
  await fillSignUp(page, LEAKED);
  await expect.poll(() => sent.length).toBe(1);
  expect(asked).toHaveLength(1);
});

test("signing in is not checked, so older short passwords still work", async ({ page }) => {
  const asked = await stubLookup(page);
  let tried = 0;
  await page.route("**/auth/v1/token**", (route) => {
    tried++;
    return route.fulfill({ status: 400, headers: { "access-control-allow-origin": "*" }, json: { error_code: "invalid_credentials", msg: "Invalid login credentials" } });
  });
  await page.goto("/");
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await page.getByPlaceholder("you@example.com").fill("old@example.com");
  await page.locator('input[type="password"]').fill("old123");
  await page.locator('button[type="submit"]').click();
  await expect.poll(() => tried).toBe(1);
  expect(asked).toHaveLength(0);
});

test("password reset refuses a leaked password", async ({ page }) => {
  await stubLookup(page);
  await page.goto("/auth/update-password");
  const fields = page.locator('input[type="password"]');
  await fields.nth(0).fill(LEAKED);
  await fields.nth(1).fill(LEAKED);
  await page.getByRole("button", { name: "Update Password" }).click();
  await expect(page.getByText(MESSAGE)).toBeVisible();
});

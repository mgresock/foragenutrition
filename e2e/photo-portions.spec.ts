import { test, expect, Page } from "@playwright/test";

// Photo tab: note, retry after a failure, portion edits and what gets saved.
// The AI, Pro tier, photo upload and meal insert are stubbed, so this uses no
// AI quota and leaves nothing behind in the test account.

const email = process.env.E2E_TEST_EMAIL;
const password = process.env.E2E_TEST_PASSWORD;

test.skip(!email || !password, "Set E2E_TEST_EMAIL and E2E_TEST_PASSWORD to run the photo test");

const PIXEL = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");

async function login(page: Page) {
  await page.goto("/");
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await page.getByPlaceholder("you@example.com").fill(email!);
  await page.locator('input[type="password"]').first().fill(password!);
  await page.locator('button[type="submit"]').click();
  await expect(page).toHaveURL(/\/(dashboard|onboarding)/, { timeout: 15_000 });
}

test("photo note and portion corrections reach the saved meal", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.route("**/rest/v1/profiles*", async (route) => {
    if (route.request().method() !== "GET") return route.continue();
    const response = await route.fetch();
    const body = await response.json();
    const pro = (row: object) => ({ ...row, subscription_tier: "pro" });
    await route.fulfill({ response, json: Array.isArray(body) ? body.map(pro) : pro(body) });
  });
  await page.route("**/storage/v1/object/food-photos/**", (route) => route.fulfill({ json: { Key: "stub" } }));
  let saved: Record<string, unknown> | undefined;
  await page.route("**/rest/v1/meal_logs*", async (route) => {
    if (route.request().method() !== "POST") return route.continue();
    saved = route.request().postDataJSON();
    await route.fulfill({ status: 201, body: "" });
  });
  const sent: string[] = [];
  await page.route("**/api/analyze-food", async (route) => {
    sent.push(route.request().postDataBuffer()?.toString("latin1") ?? "");
    if (sent.length === 1) return route.fulfill({ status: 500, json: { error: "Analysis failed" } });
    await route.fulfill({ json: {
      name: "Chicken and rice", calories: 624, protein: 50, carbs: 45, fat: 20,
      components: [
        { name: "Grilled chicken", amount: "6 oz (~170g)", grams: 170, calories: 280, protein_g: 46, carbs_g: 0, fat_g: 6 },
        { name: "White rice", amount: "1 cup (~160g)", grams: 160, calories: 220, protein_g: 4, carbs_g: 45, fat_g: 0 },
        { name: "Olive oil", amount: "1 tbsp (~14g)", grams: 14, calories: 124, protein_g: 0, carbs_g: 0, fat_g: 14 },
      ],
    } });
  });

  await login(page);
  await page.goto("/dashboard/calories?method=camera");
  await page.locator('input[type="file"]').last().setInputFiles({ name: "meal.png", mimeType: "image/png", buffer: PIXEL });
  await page.getByLabel("Add a note (optional)").fill("ate half the rice");
  expect(sent).toHaveLength(0);

  // A failure explains itself and keeps the photo and note for another try
  await page.getByRole("button", { name: "Analyze photo" }).click();
  await expect(page.getByText("Couldn't analyze the photo.")).toBeVisible();
  await page.getByRole("button", { name: "Analyze photo" }).click();
  await expect(page.getByRole("heading", { name: "Chicken and rice" })).toBeVisible();
  expect(sent[1]).toContain("ate half the rice");

  await page.getByLabel("Grams of Grilled chicken").fill("340");
  await page.getByRole("button", { name: "Remove Olive oil" }).click();
  await expect(page.getByText("780", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Restore Olive oil" }).click();
  await expect(page.getByText("904", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Remove Olive oil" }).click();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  if (process.env.PHOTO_SHOT) await page.screenshot({ path: process.env.PHOTO_SHOT, fullPage: true });

  await page.getByRole("button", { name: "Add to Log" }).click();
  await expect.poll(() => saved).toBeTruthy();
  expect(saved).toMatchObject({ source: "ai_photo", calories: 780, protein_g: 96, carbs_g: 45, fat_g: 12 });
  expect(saved!.nutrition_meta).toMatchObject({ components: [{ grams: 340, ai_grams: 170 }, { grams: 160 }], removed_parts: [{ name: "Olive oil", grams: 14 }] });
  const parts = (saved!.nutrition_meta as { components: { name: string; amount: string }[] }).components;
  expect(parts.map((p) => `${p.name} ${p.amount}`)).toEqual(["Grilled chicken 340g", "White rice 1 cup (~160g)"]);
});

test("a described meal lists its ingredients and they can be corrected", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  let saved: Record<string, unknown> | undefined;
  await page.route("**/rest/v1/meal_logs*", async (route) => {
    if (route.request().method() !== "POST") return route.continue();
    saved = route.request().postDataJSON();
    await route.fulfill({ status: 201, body: "" });
  });
  await page.route("**/api/analyze-food", (route) => route.fulfill({ json: {
    name: "Chipotle bowl", calories: 930, protein: 48, carbs: 52, fat: 58,
    components: [
      { name: "Smoked Brisket", amount: "2 servings of 4 oz", grams: 227, calories: 720, protein_g: 44, carbs_g: 12, fat_g: 54, published: true },
      { name: "White Rice", amount: "1 serving, 4 oz", grams: 113, calories: 210, protein_g: 4, carbs_g: 40, fat_g: 4, published: true },
    ],
  } }));
  await login(page);
  await page.goto("/dashboard/calories?method=describe");
  await page.getByPlaceholder(/bowl of oatmeal/).fill("chipotle bowl, double brisket, white rice");
  await page.getByRole("button", { name: "Estimate with AI" }).click();
  await expect(page.getByText("720 kcal · Chipotle 2 servings of 4 oz")).toBeVisible();
  if (process.env.DESCRIBE_SHOT) await page.screenshot({ path: process.env.DESCRIBE_SHOT, fullPage: true });
  await page.getByRole("button", { name: "Remove White Rice" }).click();
  await expect(page.getByText("720", { exact: true })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.getByRole("button", { name: "Add to Log" }).click();
  await expect.poll(() => saved).toBeTruthy();
  expect(saved).toMatchObject({ source: "ai_describe", calories: 720, protein_g: 44, carbs_g: 12, fat_g: 54 });
});

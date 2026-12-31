import { test, expect, Page } from "@playwright/test";
import { rankFoods } from "../src/lib/food-rank";
import { amountUnits, cleanName, cleanServing, parseAmount } from "../src/lib/serving";

const foods = (...names: string[]) => names.map((n) => { const [name, brand = ""] = n.split("@"); return { name, brand }; });
const order = (q: string, ...names: string[]) => {
  const r = rankFoods(q, foods(...names));
  return { names: r.results.map((f) => f.name), close: r.close };
};

test("food search puts the closest names first", () => {
  expect(order("bread", "Breaded Shrimp", "Garlic Bread Crumbs", "Peanut Butter Sandwich", "White Bread", "Bread"))
    .toEqual({ names: ["Bread", "White Bread", "Garlic Bread Crumbs", "Breaded Shrimp", "Peanut Butter Sandwich"], close: 3 });
  const egg = order("eggs", "Eggplant Parmesan", "Chocolate Egg", "Egg, whole, raw, fresh");
  expect(egg).toEqual({ names: ["Egg, whole, raw, fresh", "Chocolate Egg", "Eggplant Parmesan"], close: 2 });
  // Brand counts, one-letter typos are forgiven, and the last word may be half typed
  expect(order("chobani vanila", "Vanilla Ice Cream@Breyers", "Vanilla Yogurt@Chobani")).toEqual({ names: ["Vanilla Yogurt", "Vanilla Ice Cream"], close: 1 });
  expect(order("chick", "Beef", "Chicken Breast").close).toBe(1);
  expect(order("zzz", "Bread").close).toBe(0);
});

test("plain foods lead and broken entries sink", () => {
  const macros = { protein_g: 6, carbs_g: 1, fat_g: 5, calories: 72 };
  const r = rankFoods("eggs", [
    { name: "Mini eggs", brand: "Cadbury", ...macros },
    { name: "Organic Eggs", brand: "Broken", ...macros, calories: 700 },
    { name: "Organic Eggs", brand: "Farm", ...macros },
    { name: "Egg, white, dried", brand: "USDA", generic: true, ...macros },
    { name: "Egg, whole, raw, fresh", brand: "USDA", generic: true, ...macros },
  ]);
  expect(r.results[0].name).toBe("Egg, whole, raw, fresh");
  expect(r.results.at(-1)!.brand).toBe("Broken");
  const drink = (name: string, calories: number) => ({ name, brand: "", calories, protein_g: 0, carbs_g: calories / 4, fat_g: 0 });
  expect(rankFoods("banana", [drink("Banana", 0), drink("Organic Banana", 100), drink("Fresh Banana", 90), drink("Ripe Banana", 95)]).results.at(-1)!.calories).toBe(0);
  expect(rankFoods("diet coke", [drink("Diet Coke Cherry", 0), drink("Diet Coke", 0)]).results[0].name).toBe("Diet Coke");
});

test("only everyday versions of plain foods lead", () => {
  const top = (q: string, usda: string[]) => rankFoods(q, [...usda.map((name) => ({ name, brand: "USDA", generic: true })), { name: `Organic ${q}`, brand: "Shop" }]).results.map((f) => f.name);
  expect(top("milk", ["Milk, buttermilk, dried", "Milk, sheep, fluid", "Crackers, milk", "Milk, whole, 3.25% milkfat, with added vitamin D"]).slice(0, 2))
    .toEqual(["Milk, whole, 3.25% milkfat, with added vitamin D", "Organic milk"]);
  expect(top("bread", ["Bread, cheese", "Bread, egg", "Bread, white, commercially prepared"]).slice(0, 2)).toEqual(["Bread, white, commercially prepared", "Organic bread"]);
  // Raw and cooked are both offered
  expect(top("chicken breast", ["Chicken breast, roll, oven-roasted", "Chicken, breast, boneless, skinless, raw", "Chicken, breast, meat and skin, raw", "Chicken, broiler or fryers, breast, skinless, boneless, meat only, raw",
    "Chicken, broilers or fryers, breast, meat and skin, cooked, roasted", "Chicken, broilers or fryers, breast, meat only, cooked, roasted"]).slice(0, 3))
    .toContain("Chicken, broilers or fryers, breast, meat only, cooked, roasted");
});

test("database labels are cleaned up", () => {
  expect(["2 onz (56 g)", "38 grm (38 g)", "1/5 cake (136g) (136 g)", "0.667 cup | about (30 g)", "2 Slices (56g)", "", "30 g", "1 container (170.097 g)"].map(cleanServing))
    .toEqual(["2 oz (56 g)", "38 g", "1/5 cake (136 g)", "0.667 cup (30 g)", "2 slices (56 g)", "", "30 g", "1 container (170.1 g)"]);
  expect(["OREO MUFFINS, OREO", "WHITE RICE", "Egg, whole, raw", "KELLOGG'S"].map(cleanName)).toEqual(["Oreo Muffins", "White Rice", "Egg, whole, raw", "Kellogg's"]);
});

test("serving labels convert to pieces and weight", () => {
  const factor = (basis: "serving" | "100g", size: string) => Object.fromEntries(amountUnits({ basis, serving_size: size }).map((u) => [u.label, Math.round(u.factor * 1e4) / 1e4]));
  expect(factor("serving", "2 slices (56 g)")).toEqual({ servings: 1, slices: 0.5, g: 0.0179 });
  expect(factor("100g", "2 slices (56 g)")).toEqual({ servings: 0.56, slices: 0.28, g: 0.01 });
  expect(factor("serving", "1 cup (240ml)")).toEqual({ servings: 1, ml: 0.0042 });
  expect(factor("serving", "30g")).toEqual({ servings: 1, g: 0.0333 });
  expect(factor("serving", "")).toEqual({ servings: 1 });
  expect(factor("100g", "")).toEqual({ g: 0.01 });
  expect(["0.5", "0,5", ".5", "1/2", "1 1/2"].map(parseAmount)).toEqual([0.5, 0.5, 0.5, 0.5, 1.5]);
  expect(["", "0", "0.", "-1", "1/0", "abc"].map(parseAmount)).toEqual(Array(6).fill(null));
});

const email = process.env.E2E_TEST_EMAIL;
const password = process.env.E2E_TEST_PASSWORD;

async function login(page: Page) {
  await page.goto("/");
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await page.getByPlaceholder("you@example.com").fill(email!);
  await page.locator('input[type="password"]').first().fill(password!);
  await page.locator('button[type="submit"]').click();
  await expect(page).toHaveURL(/\/(dashboard|onboarding)/, { timeout: 15_000 });
}

const shot = async (page: Page, name: string) => { if (process.env.SHOTS) { await page.waitForTimeout(400); await page.screenshot({ path: `${process.env.SHOTS}/${name}.png` }); } };

test("add button keeps the viewed day and logs half a serving", async ({ page }) => {
  test.skip(!email || !password, "Set E2E_TEST_EMAIL and E2E_TEST_PASSWORD to run this test");
  await page.setViewportSize({ width: 375, height: 812 });
  const bread = { brand: "Baker", basis: "serving", serving_size: "2 slices (56 g)", calories: 140, protein_g: 6, carbs_g: 26, fat_g: 2 };
  await page.route("**/api/food-search?q=*", (route) => route.fulfill({ json: {
    results: ["Bread", "White Bread", "Rye Bread", "Oat Bread", "Corn Bread", "Garlic Bread Crumbs", "Bread Knife Snack"].map((name, i) => ({ ...bread, id: String(i), name })), close: 6,
  } }));
  let saved: Record<string, unknown> | undefined;
  await page.route("**/rest/v1/meal_logs*", async (route) => {
    if (route.request().method() !== "POST") return route.continue();
    saved = route.request().postDataJSON();
    await route.fulfill({ status: 201, body: "" });
  });

  await login(page);
  await page.goto("/dashboard/calories");
  await page.getByRole("button", { name: "Previous day" }).click();
  await expect(page.getByText("Yesterday", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Add food" }).click();
  await shot(page, "sheet");
  await page.getByRole("button", { name: /^Search or scan/ }).click();
  await expect(page.getByText("Yesterday", { exact: true })).toBeVisible();

  await page.getByPlaceholder(/Search a food/).fill("bread");
  await expect(page.getByRole("button", { name: /Corn Bread/ })).toBeVisible();
  await expect(page.getByText("Garlic Bread Crumbs")).toBeHidden();
  await shot(page, "results");
  await page.getByRole("button", { name: "Show 2 more results" }).click();
  await expect(page.getByText("Garlic Bread Crumbs")).toBeVisible();

  await page.getByRole("button", { name: /^Bread Baker/ }).click();
  const amount = page.getByLabel(/^Amount in/);
  await amount.fill("");
  await expect(page.getByRole("button", { name: "Add to Log" })).toBeDisabled();
  await amount.pressSequentially("0.5");
  await expect(amount).toHaveValue("0.5");
  await expect(page.getByText("70", { exact: true })).toBeVisible();
  await expect(page.getByText("1 slices · 28 g")).toBeVisible();
  await page.getByLabel("Unit").selectOption("piece");
  await expect(amount).toHaveValue("1");
  await page.getByRole("button", { name: "Increase amount" }).click();
  await expect(amount).toHaveValue("2");
  await amount.fill("3");
  await expect(page.getByText("210", { exact: true })).toBeVisible();
  await page.getByLabel("Unit").selectOption("serving");
  await expect(amount).toHaveValue("1.5");
  await page.getByRole("button", { name: "0.5 servings" }).click();
  await shot(page, "amount");
  await page.getByRole("button", { name: "Add to Log" }).click();
  await expect.poll(() => saved).toBeTruthy();
  expect(saved).toMatchObject({ calories: 70, protein_g: 3, carbs_g: 13, fat_g: 1, nutrition_meta: { servings: 0.5, amount: "0.5 servings" } });
  expect(new Date(saved!.logged_at as string).getTime()).toBeLessThan(Date.now() - 12 * 3600e3);
});

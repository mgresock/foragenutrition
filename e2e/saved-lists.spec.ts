import { test, expect, Page } from "@playwright/test";
import { contentSchema, currentContent, newItems, sameName, withContent, withList, withLists, toSavedItems, type SavedCache } from "../src/lib/saved-lists";

const summary = (id: string, updated_at: string, name = id) => ({ id, name, updated_at, item_count: 1, total_cents: 100 });
const content = (updated_at: string) => contentSchema.parse({ updated_at, items: [{ name: "Eggs", estimatedPrice: 4 }], meal_plan: [] });

test("saved list contents are reused only while their version is current", () => {
  let cache: SavedCache = { lists: [summary("a", "2026-01-01T00:00:00.000001Z"), summary("b", "2026-01-02T00:00:00Z")], contents: {} };
  cache = withContent(cache, "a", content("2026-01-01T00:00:00.000001Z"));
  expect(currentContent(cache, "a")?.items[0].name).toBe("Eggs");
  // Same version: kept. Changed by a microsecond on another device: dropped. Deleted there: gone.
  expect(currentContent(withLists(cache, cache.lists), "a")).toBeDefined();
  expect(withLists(cache, [summary("a", "2026-01-01T00:00:00.000002Z")]).contents).toEqual({});
  expect(withLists(cache, [summary("b", "2026-01-02T00:00:00Z")])).toEqual({ lists: [summary("b", "2026-01-02T00:00:00Z")], contents: {} });
  expect(withList(cache, summary("a", "2026-01-03T00:00:00Z")).lists.map((l) => l.id)).toEqual(["a", "b"]);
  for (let i = 0; i < 25; i++) cache = withContent(cache, `x${i}`, content("2026-01-01T00:00:00Z"));
  expect(Object.keys(cache.contents)).toHaveLength(20);
});

test("saved items are clean copies and adding skips duplicates", () => {
  const saved = toSavedItems([{ id: "1", name: "Eggs", quantity: "12", estimatedPrice: 4, store: "", category: "Protein", checked: true, protein: null, reason: null },
    { id: "2", name: "Rice", quantity: "2 lb", estimatedPrice: 0, store: "Aldi", category: "Carbs", checked: false }]);
  expect(saved[0]).toEqual({ name: "Eggs", quantity: "12", estimatedPrice: 4, store: "", category: "Protein", protein: undefined, reason: undefined });
  expect(newItems([{ name: " eggs", quantity: "12" }], saved).map((i) => i.name)).toEqual(["Rice"]);
  expect(sameName([summary("a", "", "Weekly")], " weekly ")?.id).toBe("a");
  expect(sameName([summary("a", "", "Weekly")], "weekly", "a")).toBeUndefined();
});

const email = process.env.E2E_TEST_EMAIL;
const password = process.env.E2E_TEST_PASSWORD;
const shot = async (page: Page, name: string) => { if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/${name}.png` }); };

test("save, reuse, rename and delete a grocery list", async ({ page }) => {
  test.skip(!email || !password, "Set E2E_TEST_EMAIL and E2E_TEST_PASSWORD to run this test");
  await page.setViewportSize({ width: 375, height: 812 });
  // Stand-in tables, so the account's own lists aren't touched.
  type Row = { id: string; name: string; updated_at: string; items: unknown[]; item_count: number; total_cents: number };
  let rows: Row[] = [], tick = 0, downloads = 0, offline = false;
  let current: Record<string, unknown>[] = [
    { name: "Eggs", quantity: "12", estimated_price: 4, category: "Protein", checked: true },
    { name: "Rice", quantity: "2 lb", estimated_price: 3, category: "Carbs", checked: false }].map((i, n) => ({ id: `c${n}`, ...i }));
  const stamp = (r: Omit<Row, "updated_at" | "item_count" | "total_cents">): Row => ({ ...r, updated_at: new Date(Date.UTC(2026, 0, 1, 0, 0, ++tick)).toISOString(), item_count: r.items.length, total_cents: 700 });
  await page.route("**/rest/v1/grocery_lists*", (r) => r.fulfill({ json: [{ id: "current", meal_plan: [], budget_cents: null }] }));
  await page.route("**/rest/v1/grocery_items*", (r) => r.fulfill({ json: current }));
  await page.route("**/rest/v1/rpc/save_grocery_plan*", (r) => {
    const items = r.request().postDataJSON().p_items as Record<string, unknown>[];
    current = items.map((i, n) => ({ ...i, id: `n${n}`, estimated_price: i.estimatedPrice }));
    return r.fulfill({ json: "current" });
  });
  await page.route("**/rest/v1/saved_grocery_lists*", (r) => {
    if (offline) return r.abort();
    const q = r.request(), id = new URL(q.url()).searchParams.get("id")?.slice(3), at = rows.findIndex((x) => x.id === id);
    if (q.method() === "POST") { const row = stamp({ id: `s${tick}`, ...q.postDataJSON() }); rows.push(row); return r.fulfill({ status: 201, json: row }); }
    if (q.method() === "PATCH") { rows[at] = stamp({ ...rows[at], ...q.postDataJSON() }); return r.fulfill({ json: rows[at] }); }
    if (q.method() === "DELETE") { rows = rows.filter((x) => x.id !== id); return r.fulfill({ status: 204, body: "" }); }
    if (id) { downloads++; return at < 0 ? r.fulfill({ status: 406, json: { code: "PGRST116" } }) : r.fulfill({ json: rows[at] }); }
    return r.fulfill({ json: rows.map((x) => ({ ...x, items: undefined, meal_plan: undefined })) });
  });

  await page.goto("/");
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await page.getByPlaceholder("you@example.com").fill(email!);
  await page.locator('input[type="password"]').first().fill(password!);
  await page.locator('button[type="submit"]').click();
  await expect(page).toHaveURL(/\/(dashboard|onboarding)/, { timeout: 15_000 });
  await page.goto("/dashboard/grocery");

  await page.getByRole("button", { name: "Save this list" }).click();
  await page.getByLabel("List name").fill("Weekly shop");
  await shot(page, "saved-form");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText("Saved “Weekly shop”.")).toBeVisible();
  expect(rows[0].items).not.toContainEqual(expect.objectContaining({ checked: true }));

  // Just saved here, so opening it downloads nothing. Adding skips duplicates.
  await page.getByRole("button", { name: "Remove Rice" }).click();
  current = current.filter((i) => i.name !== "Rice");
  await page.getByRole("button", { name: "View saved lists" }).click();
  await page.getByRole("button", { name: /^Weekly shop/ }).click();
  await shot(page, "saved-open");
  await page.getByRole("button", { name: "Use this list" }).click();
  await page.getByRole("button", { name: "Add to it" }).click();
  await expect(page.getByText("Added 1 item from “Weekly shop”. 1 already on your list.")).toBeVisible();
  expect(downloads).toBe(0);
  await expect(page.getByRole("button", { name: "In cart: Eggs" })).toHaveAttribute("aria-pressed", "true");

  // Changed on another device: the new version is downloaded once, then reused.
  rows[0] = stamp({ ...rows[0], items: [{ name: "Oats", quantity: "1 kg", estimatedPrice: 7 }] });
  await page.reload();
  await page.getByRole("button", { name: /^Saved lists/ }).click();
  await expect(page.getByText(/^1 item ·/)).toBeVisible();
  const openIt = () => page.getByRole("button", { name: /^Weekly shop/ }).click();
  await openIt();
  await expect(page.getByText("Oats")).toBeVisible();
  await openIt(); await openIt();
  await expect(page.getByText("Oats")).toBeVisible();
  expect(downloads).toBe(1);

  // No connection: the copy on this device still opens, and says so.
  offline = true;
  await page.reload();
  await page.getByRole("button", { name: /^Saved lists/ }).click();
  await expect(page.getByText(/Showing the copy on this device/)).toBeVisible({ timeout: 20_000 });
  await openIt();
  await expect(page.getByText("Oats")).toBeVisible();
  offline = false;
  await page.getByRole("button", { name: "Retry" }).click();
  await expect(page.getByText(/Showing the copy/)).toBeHidden();

  await page.getByRole("button", { name: "Use this list" }).click();
  await page.getByRole("button", { name: "Replace it" }).click();
  await expect(page.getByText("Now using “Weekly shop”.")).toBeVisible();
  await expect(page.getByRole("button", { name: "In cart: Eggs" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "In cart: Oats" })).toHaveAttribute("aria-pressed", "false");

  await page.getByRole("button", { name: /^Saved lists/ }).click();
  await openIt();
  await page.getByRole("button", { name: "Rename" }).click();
  await page.getByLabel("New name").fill("Bulk week");
  await page.getByRole("button", { name: "Save name" }).click();
  await expect(page.getByRole("button", { name: /^Bulk week/ })).toBeVisible();
  await page.getByRole("button", { name: "Delete", exact: true }).click();
  await page.getByRole("button", { name: "Delete list" }).click();
  await expect(page.getByText("No saved lists yet")).toBeVisible();

  // Signing out leaves nothing behind on a shared computer.
  const stored = () => page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith("forage_saved_lists")).length);
  expect(await stored()).toBe(1);
  await page.route("**/auth/v1/logout*", (r) => r.fulfill({ status: 204, body: "" }));
  await page.goto("/dashboard/settings");
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect.poll(stored).toBe(0);
});

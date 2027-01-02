import { z } from "zod";
import { mealPlanSchema } from "./validation";

// Saved grocery lists and their browser cache. The database is the source of
// truth; the cache only makes the page appear at once. It is kept per user, the
// overview is re-checked on every visit, and a list's contents are reused only
// while `updated_at` (set by the database) still matches.

export const MAX_SAVED = 50;
const MAX_CONTENTS = 20;
const PREFIX = "forage_saved_lists:";

const itemSchema = z.object({
  name: z.string().min(1), quantity: z.string().nullish().transform((v) => v ?? ""),
  estimatedPrice: z.coerce.number().nonnegative(), store: z.string().nullish().transform((v) => v ?? ""),
  category: z.string().nullish().transform((v) => v || "Other"),
  protein: z.coerce.number().nullish().transform((v) => v ?? undefined),
  reason: z.string().nullish().transform((v) => v ?? undefined),
});
export const summarySchema = z.object({
  id: z.string(), name: z.string(), item_count: z.number(), total_cents: z.number(), updated_at: z.string(),
});
export const contentSchema = z.object({
  updated_at: z.string(), items: z.array(itemSchema).min(1).max(500), meal_plan: mealPlanSchema.catch([]),
});
const cacheSchema = z.object({
  lists: z.array(summarySchema), contents: z.record(z.string(), contentSchema).catch({}),
});

export type SavedItem = z.infer<typeof itemSchema>;
export type SavedSummary = z.infer<typeof summarySchema>;
export type SavedContent = z.infer<typeof contentSchema>;
export type SavedPlan = z.input<typeof mealPlanSchema>;
export type SavedCache = z.infer<typeof cacheSchema>;

export const savedKey = (userId: string) => PREFIX + userId;

export function readSaved(userId: string): SavedCache | null {
  try {
    // Another account used this browser: its lists shouldn't stay behind.
    for (const key of Object.keys(localStorage)) if (key.startsWith(PREFIX) && key !== savedKey(userId)) localStorage.removeItem(key);
    return cacheSchema.safeParse(JSON.parse(localStorage.getItem(savedKey(userId)) || "null")).data ?? null;
  } catch { return null; }
}

export function writeSaved(userId: string, cache: SavedCache) {
  try {
    localStorage.setItem(savedKey(userId), JSON.stringify(cache));
  } catch {
    // Full: keep the overview, or nothing. Never leave an older copy behind.
    try { localStorage.setItem(savedKey(userId), JSON.stringify({ lists: cache.lists, contents: {} })); }
    catch { try { localStorage.removeItem(savedKey(userId)); } catch { /* Storage disabled. */ } }
  }
}

export function clearSaved() {
  try { for (const key of Object.keys(localStorage)) if (key.startsWith(PREFIX)) localStorage.removeItem(key); }
  catch { /* Storage disabled. */ }
}

// A fresh overview replaces the old one, which also removes lists deleted on
// another device. Contents survive only if their version is still current.
export function withLists(cache: SavedCache, lists: SavedSummary[]): SavedCache {
  const current = new Map(lists.map((l) => [l.id, l.updated_at]));
  return {
    lists: [...lists].sort((a, b) => Date.parse(b.updated_at) - Date.parse(a.updated_at)),
    contents: Object.fromEntries(Object.entries(cache.contents).filter(([id, c]) => current.get(id) === c.updated_at)),
  };
}

export const withList = (cache: SavedCache, list: SavedSummary) =>
  withLists(cache, [...cache.lists.filter((l) => l.id !== list.id), list]);

export function withContent(cache: SavedCache, id: string, content: SavedContent): SavedCache {
  const rest = Object.entries(cache.contents).filter(([key]) => key !== id);
  return { ...cache, contents: Object.fromEntries([...rest, [id, content] as const].slice(-MAX_CONTENTS)) };
}

export const currentContent = (cache: SavedCache, id: string) => {
  const content = cache.contents[id];
  return content && content.updated_at === cache.lists.find((l) => l.id === id)?.updated_at ? content : undefined;
};

export const sameName = (lists: SavedSummary[], name: string, except?: string) =>
  lists.find((l) => l.id !== except && l.name.toLowerCase() === name.trim().toLowerCase());

// What gets saved: a clean copy, without ticks or row ids.
export const toSavedItems = (items: unknown[]): SavedItem[] => z.array(itemSchema).parse(items);

// Adding a saved list skips items that are already on the current one.
export function newItems(current: { name: string; quantity: string }[], saved: SavedItem[]): SavedItem[] {
  const key = (i: { name: string; quantity: string }) => `${i.name.trim().toLowerCase()}|${i.quantity.trim().toLowerCase()}`;
  const have = new Set(current.map(key));
  return saved.filter((i) => !have.has(key(i)));
}

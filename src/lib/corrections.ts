// Turns a user's past portion corrections into prompt lines, so the photo AI
// can learn what it tends to get wrong for that person. Portion edits are saved
// by adjustPortions() inside meal_logs.nutrition_meta.

interface Part { name?: unknown; grams?: unknown; ai_grams?: unknown }

const MAX_LINES = 15;
const MIN_CHANGE = 0.1; // smaller edits are noise

// Names come from user-writable rows, so clean them before they reach a prompt.
const clean = (v: unknown) =>
  String(v ?? "").normalize("NFKC").replace(/[\x00-\x1F\x7F<>]/g, " ").trim().slice(0, 60);
const weight = (v: unknown) => (typeof v === "number" && v > 0 && v <= 5000 ? Math.round(v) : 0);
const list = (v: unknown): Part[] => (Array.isArray(v) ? v.filter((p) => p && typeof p === "object") : []);

// `metas`: nutrition_meta of recent photo meals, newest first.
export function correctionNotes(metas: unknown[]): { meals: number; lines: string[] } {
  const lines = new Set<string>(); // a copied meal repeats the same correction
  let meals = 0;
  for (const meta of metas) {
    const m = (meta ?? {}) as { components?: unknown; removed_parts?: unknown };
    const kept = list(m.components);
    const removed = list(m.removed_parts);
    if (!kept.some((p) => weight(p.grams)) && !removed.length) continue; // logged before portions existed
    meals++;

    // Everything cut by the same share means they ate part of it, not that the AI was wrong.
    const ratios = kept.map((p) => (weight(p.ai_grams) ? weight(p.grams) / weight(p.ai_grams) : 1));
    if (!removed.length && ratios.length > 1 && Math.max(...ratios) < 0.95 && Math.max(...ratios) - Math.min(...ratios) < 0.1) continue;

    for (const p of kept) {
      const name = clean(p.name), was = weight(p.ai_grams), now = weight(p.grams);
      if (name && was && now && Math.abs(now / was - 1) >= MIN_CHANGE) lines.add(`${name}: you estimated ${was}g, they corrected it to ${now}g`);
    }
    for (const p of removed) {
      const name = clean(p.name), was = weight(p.grams);
      if (name) lines.add(`${name}: you estimated ${was ? `${was}g` : "some"}, they removed it`);
    }
  }
  return { meals, lines: [...lines].slice(0, MAX_LINES) };
}

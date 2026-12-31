// Rescales an AI photo estimate when the user corrects a portion weight.
// Always computed from the original estimate, so repeated edits don't drift.

export interface PortionPart {
  name: string;
  amount: string;
  calories: number;
  protein_g: number;
  carbs_g: number;
  fat_g: number;
  grams?: number; // the AI's weight estimate; parts without one can only be removed
  from?: string; // where the numbers came from: a restaurant's name or "web"; unset = AI estimate
  ai_grams?: number; // set when the user changed `grams`; read by corrections.ts
}

interface Meal {
  calories: number;
  protein_g: number;
  carbs_g: number;
  fat_g: number;
  nutrition_meta?: { components?: PortionPart[]; removed_parts?: { name: string; grams?: number }[] };
}

export const MAX_GRAMS = 5000;

const round1 = (n: number) => Math.round(n * 10) / 10;

// `grams[i]` is what the user typed for part i. undefined = untouched;
// "" or "0" = left out.
export function adjustPortions<T extends Meal>(meal: T, grams: (string | undefined)[]): T {
  const parts = meal.nutrition_meta?.components ?? [];
  const ratios = parts.map((p, i) => {
    const typed = grams[i];
    if (typed === undefined) return 1;
    const g = Math.min(MAX_GRAMS, Math.max(0, Number(typed) || 0));
    return p.grams ? g / p.grams : g > 0 ? 1 : 0;
  });
  if (ratios.every((r) => r === 1)) return meal;

  const total = (key: "calories" | "protein_g" | "carbs_g" | "fat_g" | "grams", scaled: boolean) =>
    parts.reduce((s, p, i) => s + (p[key] ?? 0) * (scaled ? ratios[i] : 1), 0);
  const change = (key: Parameters<typeof total>[0]) => {
    const before = total(key, false);
    return before > 0 ? total(key, true) / before : 1;
  };

  // The estimate has micronutrients for the whole meal only, so approximate:
  // each follows the macro it belongs to, and the rest follow total weight.
  const meta: Record<string, unknown> = { ...meal.nutrition_meta };
  const factor: Record<string, number> = {
    saturated_fat_g: change("fat_g"), fiber_g: change("carbs_g"), sugar_g: change("carbs_g"),
  };
  for (const key of ["sodium_mg", "vitamin_c_mg", "vitamin_d_mcg", "vitamin_b12_mcg", "calcium_mg", "iron_mg", "potassium_mg", "magnesium_mg"])
    factor[key] = change("grams");
  for (const [key, f] of Object.entries(factor))
    if (typeof meta[key] === "number") meta[key] = round1((meta[key] as number) * f);

  meta.components = parts.flatMap((p, i) => {
    const r = ratios[i];
    if (r === 0) return [];
    if (r === 1) return [p];
    const g = round1((p.grams ?? 0) * r);
    return [{
      ...p, amount: `${g}g`, grams: g, ai_grams: p.grams, calories: Math.round(p.calories * r),
      protein_g: round1(p.protein_g * r), carbs_g: round1(p.carbs_g * r), fat_g: round1(p.fat_g * r),
    }];
  });

  const removed = parts.filter((_, i) => ratios[i] === 0);
  if (removed.length) meta.removed_parts = removed.map((p) => ({ name: p.name, grams: p.grams }));

  return {
    ...meal,
    calories: Math.round(total("calories", true)),
    protein_g: round1(total("protein_g", true)),
    carbs_g: round1(total("carbs_g", true)),
    fat_g: round1(total("fat_g", true)),
    nutrition_meta: meta as T["nutrition_meta"],
  };
}

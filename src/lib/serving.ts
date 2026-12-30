// Turns a food's label serving ("2 slices (56 g)") into amounts a person can
// log: servings, pieces or weight. `factor` converts one unit into multiples of
// the food's nutrition values, which are per serving or per 100g.

export interface AmountUnit { id: "serving" | "piece" | "weight"; label: string; factor: number; start: number; step: number }

const number = (raw: string): number => {
  const m = raw.trim().replace(",", ".").match(/^(?:(\d+)\s+)?(\d+)\s*\/\s*(\d+)$/);
  if (m) return Number(m[3]) ? Number(m[1] ?? 0) + Number(m[2]) / Number(m[3]) : NaN;
  return /^(\d+\.?\d*|\.\d+)$/.test(raw.trim().replace(",", ".")) ? Number(raw.trim().replace(",", ".")) : NaN;
};

// What the user typed: "0.5", "0,5", "1/2" or "1 1/2". null when it isn't a usable amount.
export function parseAmount(raw: string): number | null {
  const n = number(raw);
  return Number.isFinite(n) && n > 0 && n <= 10000 ? n : null;
}

export function amountUnits(food: { basis: "serving" | "100g"; serving_size: string }): AmountUnit[] {
  const size = food.serving_size;
  const weight = size.match(/(\d+(?:[.,]\d+)?)\s*(g|gr|grams?|ml)\b/i);
  const grams = weight ? number(weight[1]) : 0;
  const weightLabel = weight && /ml/i.test(weight[2]) ? "ml" : "g";
  const perServing = food.basis === "serving" ? 1 : grams > 0 ? grams / 100 : 0;

  const units: AmountUnit[] = [];
  if (perServing) units.push({ id: "serving", label: "servings", factor: perServing, start: 1, step: 0.5 });

  const piece = size.match(/^\s*(\d+\s+\d+\/\d+|\d+\/\d+|\d+(?:[.,]\d+)?)\s*([a-z][a-z ]*)/i);
  const count = piece ? number(piece[1]) : 0;
  const label = piece?.[2].trim().toLowerCase().slice(0, 20) ?? "";
  // One piece per serving is the same as counting servings
  if (perServing && count > 0 && count !== 1 && !/^(g|gr|grams?|ml|cl|l|oz|fl oz|ounces?|servings?|portions?)$/.test(label))
    units.push({ id: "piece", label, factor: perServing / count, start: count, step: count < 1 ? 0.25 : 1 });

  if (food.basis === "100g") units.push({ id: "weight", label: weightLabel, factor: 0.01, start: 100, step: 10 });
  else if (grams > 0) units.push({ id: "weight", label: weightLabel, factor: 1 / grams, start: grams, step: 10 });
  return units;
}

export const tidy = (n: number) => String(Math.round(n * 100) / 100);

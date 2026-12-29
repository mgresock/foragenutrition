import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { rankFoods } from "@/lib/food-rank";
import { cacheGet, cacheSet, cacheKey } from "@/lib/cache";

// Food database lookup via Open Food Facts (free, open, 2.5M+ branded products).
// Two modes: ?q=<text> for a name search, ?barcode=<digits> for a scan lookup.
// Auth-gated; results normalized to the app's macro shape. Per-serving values
// are used when available, otherwise per-100g (flagged via `basis`).

export interface FoodResult {
  id: string;            // barcode (Open Food Facts code)
  name: string;
  brand: string;
  basis: "serving" | "100g";
  serving_size: string;  // e.g. "30 g" when known
  calories: number;
  protein_g: number;
  carbs_g: number;
  fat_g: number;
  fiber_g?: number;
  sugar_g?: number;
  saturated_fat_g?: number;
  sodium_mg?: number;
  image?: string;
  grade?: string;        // Nutri-Score a–e
}

const UA = `Forage/1.0 (${process.env.NEXT_PUBLIC_SITE_URL ?? "https://foragenutrition.app"})`;
const FIELDS = "code,product_name,brands,nutriments,serving_size,image_small_url,nutrition_grades";

type Nutriments = Record<string, number | string | undefined>;

function num(v: number | string | undefined): number | undefined {
  if (v == null) return undefined;
  const n = typeof v === "number" ? v : parseFloat(v);
  return Number.isFinite(n) ? n : undefined;
}

// Build a normalized result, preferring per-serving values, else per-100g.
function normalize(p: {
  code?: string;
  product_name?: string;
  brands?: string;
  nutriments?: Nutriments;
  serving_size?: string;
  image_small_url?: string;
  nutrition_grades?: string;
}): FoodResult | null {
  const name = (p.product_name ?? "").trim();
  if (!name) return null;
  const n = p.nutriments ?? {};

  const hasServing = num(n["energy-kcal_serving"]) != null;
  const basis: "serving" | "100g" = hasServing ? "serving" : "100g";
  const k = (base: string) => num(n[`${base}_${basis}`]);

  const calories = num(n[`energy-kcal_${basis}`]);
  if (calories == null) return null; // skip items with no calorie data — not useful to log

  const saltG = k("salt"); // sometimes the only field; salt is 2.5x sodium by weight
  const sodiumG = k("sodium") ?? (saltG != null ? saltG / 2.5 : undefined);
  const round = (v: number | undefined, d = 1) => (v == null ? undefined : Math.round(v * 10 ** d) / 10 ** d);

  return {
    id: (p.code ?? "").trim() || name,
    name,
    brand: (p.brands ?? "").split(",")[0]?.trim() ?? "",
    basis,
    serving_size: (p.serving_size ?? "").trim(),
    calories: Math.round(calories),
    protein_g: round(k("proteins")) ?? 0,
    carbs_g: round(k("carbohydrates")) ?? 0,
    fat_g: round(k("fat")) ?? 0,
    fiber_g: round(k("fiber")),
    sugar_g: round(k("sugars")),
    saturated_fat_g: round(k("saturated-fat")),
    sodium_mg: sodiumG != null ? Math.round(sodiumG * 1000) : undefined,
    image: p.image_small_url || undefined,
    grade: (p.nutrition_grades ?? "").trim() || undefined,
  };
}

// USDA FoodData Central fallback — denser coverage for generic/whole foods.
// Uses the free key (set USDA_FDC_API_KEY in env; DEMO_KEY works at low volume).
async function usdaSearch(q: string): Promise<FoodResult[]> {
  const key = process.env.USDA_FDC_API_KEY || "DEMO_KEY";
  try {
    const res = await fetch(
      `https://api.nal.usda.gov/fdc/v1/foods/search?api_key=${key}&query=${encodeURIComponent(q)}&pageSize=12&dataType=${encodeURIComponent("Foundation,SR Legacy,Branded")}`,
      { signal: AbortSignal.timeout(8000) }
    );
    if (!res.ok) return [];
    const data = await res.json();
    const foods: Array<Record<string, unknown>> = Array.isArray(data.foods) ? data.foods : [];
    const round = (v: number | undefined) => (v == null ? undefined : Math.round(v * 10) / 10);
    const out: FoodResult[] = [];
    for (const f of foods) {
      const nutr = (f.foodNutrients as Array<Record<string, unknown>>) ?? [];
      const byId = (id: number) => { const n = nutr.find((x) => Number(x.nutrientId) === id); return n ? Number(n.value) : undefined; };
      const cal = byId(1008); // Energy (kcal), per 100g
      const name = String(f.description ?? "").trim();
      if (cal == null || !name) continue;
      const sodium = byId(1093);
      // Branded foods say what a serving is, e.g. "2 slices" + 56 g
      const unit = String(f.servingSizeUnit ?? "").toLowerCase().replace(/^grm$/, "g").replace(/^mlt$/, "ml");
      const size = Number(f.servingSize) > 0 && /^(g|ml)$/.test(unit) ? `${Math.round(Number(f.servingSize) * 10) / 10} ${unit}` : "";
      const household = String(f.householdServingFullText ?? "").trim().toLowerCase().slice(0, 40);
      out.push({
        id: `usda:${f.fdcId}`, name, brand: String(f.brandOwner ?? f.brandName ?? "USDA").trim(),
        basis: "100g", serving_size: size && household ? `${household} (${size})` : size, calories: Math.round(cal),
        protein_g: round(byId(1003)) ?? 0, carbs_g: round(byId(1005)) ?? 0, fat_g: round(byId(1004)) ?? 0,
        fiber_g: round(byId(1079)), sugar_g: round(byId(2000)), saturated_fat_g: round(byId(1258)),
        sodium_mg: sodium != null ? Math.round(sodium) : undefined,
      });
    }
    return out;
  } catch { return []; }
}

export async function GET(req: NextRequest) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const params = req.nextUrl.searchParams;
  const barcode = (params.get("barcode") ?? "").replace(/[^0-9]/g, "").slice(0, 14);
  const q = (params.get("q") ?? "").toString().slice(0, 120).trim();

  try {
    // ── Barcode lookup ──
    if (barcode) {
      const ck = cacheKey("off:barcode:v2", barcode);
      const cached = await cacheGet<FoodResult>(ck);
      if (cached) return NextResponse.json({ result: cached, cached: true });

      const res = await fetch(
        `https://world.openfoodfacts.org/api/v2/product/${barcode}.json?fields=${FIELDS}`,
        { headers: { "User-Agent": UA }, signal: AbortSignal.timeout(8000) }
      );
      if (!res.ok) return NextResponse.json({ error: "Lookup failed" }, { status: 502 });
      const data = await res.json();
      if (data.status !== 1 || !data.product) {
        return NextResponse.json({ result: null, error: "not_found" }, { status: 404 });
      }
      const result = normalize({ code: barcode, ...data.product });
      if (!result) return NextResponse.json({ result: null, error: "no_nutrition" }, { status: 404 });
      await cacheSet(ck, result);
      return NextResponse.json({ result });
    }

    // ── Text search ──
    if (q.length >= 2) {
      const ck = cacheKey("off:q:v2", q);
      const cached = await cacheGet<{ results: FoodResult[]; close: number }>(ck);
      if (cached) return NextResponse.json({ ...cached, cached: true });

      // Fetch more than we show, then rank by closeness to the query
      const url =
        `https://world.openfoodfacts.org/cgi/search.pl?search_terms=${encodeURIComponent(q)}` +
        `&search_simple=1&action=process&json=1&page_size=60&fields=${FIELDS}`;
      const products: unknown[] | null = await fetch(url, { headers: { "User-Agent": UA }, signal: AbortSignal.timeout(9000) })
        .then(async (r) => { const d = r.ok ? await r.json() : null; return Array.isArray(d?.products) ? d.products : null; })
        .catch(() => null);

      const seen = new Set<string>();
      const fresh = (r: FoodResult | null): r is FoodResult => {
        const key = r ? `${r.brand}|${r.name}`.toLowerCase() : "";
        if (!r || seen.has(key)) return false;
        seen.add(key);
        return true;
      };
      const foods = (products ?? []).map((p) => normalize(p as Parameters<typeof normalize>[0])).filter(fresh);

      // Fill in with USDA FoodData Central when few results are actually close
      let ranked = rankFoods(q, foods);
      if (ranked.close < 5) ranked = rankFoods(q, [...foods, ...(await usdaSearch(q)).filter(fresh)]);
      if (!products && !ranked.results.length) return NextResponse.json({ error: "Search failed" }, { status: 502 });

      const body = { results: ranked.results.slice(0, 25), close: Math.min(ranked.close, 25) };
      if (products) await cacheSet(ck, body, 60 * 60 * 24 * 7); // searches: 7-day TTL
      return NextResponse.json(body);
    }

    return NextResponse.json({ error: "Provide q or barcode" }, { status: 400 });
  } catch {
    return NextResponse.json({ error: "Food lookup unavailable right now — try again." }, { status: 503 });
  }
}

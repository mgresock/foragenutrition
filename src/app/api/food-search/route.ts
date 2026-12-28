import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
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

  const hasServing = num(n["energy-kcal_serving"]) != null || num(n["proteins_serving"]) != null;
  const basis: "serving" | "100g" = hasServing ? "serving" : "100g";
  const k = (base: string) => num(n[`${base}_${basis}`]);

  const calories = num(n[`energy-kcal_${basis}`]) ?? (basis === "serving" ? num(n["energy-kcal_100g"]) : undefined);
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
      out.push({
        id: `usda:${f.fdcId}`, name, brand: String(f.brandOwner ?? f.brandName ?? "USDA").trim(),
        basis: "100g", serving_size: "", calories: Math.round(cal),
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
      const ck = cacheKey("off:barcode", barcode);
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
      const ck = cacheKey("off:q", q);
      const cached = await cacheGet<FoodResult[]>(ck);
      if (cached) return NextResponse.json({ results: cached, cached: true });

      const url =
        `https://world.openfoodfacts.org/cgi/search.pl?search_terms=${encodeURIComponent(q)}` +
        `&search_simple=1&action=process&json=1&page_size=24&fields=${FIELDS}`;
      const res = await fetch(url, { headers: { "User-Agent": UA }, signal: AbortSignal.timeout(9000) });
      if (!res.ok) return NextResponse.json({ error: "Search failed" }, { status: 502 });
      const data = await res.json();
      const products: unknown[] = Array.isArray(data.products) ? data.products : [];
      const seen = new Set<string>();
      const results = products
        .map((p) => normalize(p as Parameters<typeof normalize>[0]))
        .filter((r): r is FoodResult => {
          if (!r) return false;
          const key = `${r.brand}|${r.name}`.toLowerCase();
          if (seen.has(key)) return false;
          seen.add(key);
          return true;
        })
        .slice(0, 20);

      // Densify thin Open Food Facts results with USDA FoodData Central.
      if (results.length < 8) {
        for (const u of await usdaSearch(q)) {
          const key = `${u.brand}|${u.name}`.toLowerCase();
          if (!seen.has(key)) { seen.add(key); results.push(u); }
          if (results.length >= 20) break;
        }
      }

      await cacheSet(ck, results, 60 * 60 * 24 * 7); // searches: 7-day TTL
      return NextResponse.json({ results });
    }

    return NextResponse.json({ error: "Provide q or barcode" }, { status: 400 });
  } catch {
    return NextResponse.json({ error: "Food lookup unavailable right now — try again." }, { status: 503 });
  }
}

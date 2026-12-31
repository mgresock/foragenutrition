import { applyMenu, chainsIn, menuNames, menuRules } from "@/lib/restaurants";
import { correctionNotes } from "@/lib/corrections";
import { NextRequest, NextResponse } from "next/server";
import Anthropic from "@anthropic-ai/sdk";
import { VISION_MODEL, effort } from "@/lib/ai";
import { createClient } from "@/lib/supabase/server";
import { checkAiAccess } from "@/lib/subscription";
import { cacheGet, cacheSet, cacheKey } from "@/lib/cache";

const client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });

// A web lookup can take a while
export const maxDuration = 60;

const MAX_IMAGE_BYTES = 7 * 1024 * 1024; // base64 adds ~33%; keeps us under the API's image limit
const ALLOWED_IMAGE_TYPES = new Set(["image/jpeg", "image/png", "image/webp", "image/gif"]);

// Tool schema — Claude fills typed parameters instead of generating free-form JSON.
// This is far more consistent than text generation for numeric values.
const NUTRITION_TOOL: Anthropic.Tool = {
  name: "log_nutrition",
  description: "Record the exact nutritional content of a food item or meal.",
  input_schema: {
    type: "object" as const,
    properties: {
      name:           { type: "string",  description: "Descriptive name of the food or meal" },
      items: {
        type: "array",
        description: "REQUIRED. Break the meal into each distinct component (every food, plus cooking oils/sauces/dressings). Estimate each component's portion and macros SEPARATELY using standard nutrition data — the meal totals MUST equal the sum of these items. This itemized approach is far more accurate than guessing a single total.",
        items: {
          type: "object",
          properties: {
            name:     { type: "string",  description: "Component name, e.g. 'Grilled chicken breast'" },
            portion:  { type: "string",  description: "Estimated portion with a weight, e.g. '6 oz (~170g)', '1 cup (~150g)', '1 tbsp (~14g)'" },
            grams:    { type: "number",  description: "The same portion as a single weight in grams (use grams for liquids too)" },
            calories: { type: "integer" },
            protein:  { type: "number" },
            carbs:    { type: "number" },
            fat:      { type: "number" },
          },
          required: ["name", "portion", "grams", "calories", "protein", "carbs", "fat"],
        },
      },
      calories:       { type: "integer", description: "Total calories (kcal) — must equal the sum of items" },
      protein:        { type: "number",  description: "Protein in grams — sum of items" },
      carbs:          { type: "number",  description: "Total carbohydrates in grams — sum of items" },
      fat:            { type: "number",  description: "Total fat in grams — sum of items" },
      fiber:          { type: "number",  description: "Dietary fiber in grams" },
      sugar:          { type: "number",  description: "Total sugar in grams" },
      saturated_fat:  { type: "number",  description: "Saturated fat in grams" },
      sodium:         { type: "integer", description: "Sodium in milligrams" },
      protein_quality: { type: "string", enum: ["complete", "incomplete", "mixed"], description: "complete=animal proteins with all EAAs; incomplete=plant proteins; mixed=combination" },
      carb_type:      { type: "string",  enum: ["simple", "complex", "mixed"], description: "simple=sugars/white bread; complex=whole grains/veg; mixed=both" },
      confidence:     { type: "string",  enum: ["high", "medium", "low"] },
      notes:          { type: "string",  description: "One sentence about this food's nutritional profile" },
      vitamin_c_mg:   { type: "integer", description: "Vitamin C in milligrams — estimate from ingredients if exact value unknown" },
      vitamin_d_mcg:  { type: "number",  description: "Vitamin D in micrograms — estimate from ingredients" },
      vitamin_b12_mcg:{ type: "number",  description: "Vitamin B12 in micrograms — estimate from ingredients" },
      calcium_mg:     { type: "integer", description: "Calcium in milligrams — estimate from ingredients" },
      iron_mg:        { type: "number",  description: "Iron in milligrams — estimate from ingredients" },
      potassium_mg:   { type: "integer", description: "Potassium in milligrams — estimate from ingredients" },
      magnesium_mg:   { type: "integer", description: "Magnesium in milligrams — estimate from ingredients" },
    },
    required: ["name", "items", "calories", "protein", "carbs", "fat", "fiber", "sugar", "saturated_fat", "sodium", "protein_quality", "carb_type", "confidence", "notes", "vitamin_c_mg", "vitamin_d_mcg", "vitamin_b12_mcg", "calcium_mg", "iron_mg", "potassium_mg", "magnesium_mg"],
  },
};

// The text version of the tool: each item also says where its numbers came from,
// and is tied to a published menu item when we have that restaurant.
function textTool(menu: string[]): Anthropic.Tool {
  const tool = structuredClone(NUTRITION_TOOL) as Anthropic.Tool;
  const item = (tool.input_schema.properties as { items: { items: { properties: Record<string, unknown>; required: string[] } } }).items.items;
  item.properties.looked_up = { type: "boolean", description: "true only if this item's numbers came from a web search result" };
  item.required.push("looked_up");
  if (menu.length) {
    item.properties.menu_item = { type: "string", enum: [...menu, "none"], description: "Exactly matching published menu item, or none" };
    item.properties.servings = { type: "number", description: "How many of the listed serving; double is 2" };
    item.required.push("menu_item", "servings");
  }
  return tool;
}

// Runs on Anthropic's side. Each search costs 1 cent plus the text it reads.
const WEB_SEARCH = { type: "web_search_20250305", name: "web_search", max_uses: 2 } as unknown as Anthropic.Tool;

// Claude keeps the tool list and system prompt for 5 minutes, so requests close
// together pay a fraction of the price for that part. The prompt cache only
// helps repeat instructions; Redis (cacheGet) skips the request altogether.
const cachedSystem = (text: string): Anthropic.TextBlockParam[] => [{ type: "text", text, cache_control: { type: "ephemeral" } }];

function extractToolInput(response: Anthropic.Message): Record<string, unknown> | null {
  if (response.stop_reason !== "tool_use") return null; // cut off mid-call
  const block = response.content.find((b) => b.type === "tool_use");
  if (!block || block.type !== "tool_use") return null;
  return block.input as Record<string, unknown>;
}

// Ground the macro totals in the per-item breakdown: recompute calories/protein/
// carbs/fat as the SUM of the items the model itemized (rather than trusting a
// holistic guess), and expose the breakdown as `components` for the UI.
function groundFromItems(input: Record<string, unknown>): Record<string, unknown> {
  const items = Array.isArray(input.items) ? (input.items as Array<Record<string, unknown>>) : [];
  if (items.length === 0) return input;
  const r1 = (n: number) => Math.round(n * 10) / 10;
  const sum = (k: string) => items.reduce((s, it) => s + (Number(it[k]) || 0), 0);
  const components = items.map((it) => ({
    name: String(it.name ?? "").slice(0, 80),
    amount: String(it.portion ?? "").slice(0, 60),
    calories: Math.round(Number(it.calories) || 0),
    protein_g: r1(Number(it.protein) || 0),
    carbs_g: r1(Number(it.carbs) || 0),
    fat_g: r1(Number(it.fat) || 0),
    // Weight behind the editable portions on the photo tab
    ...(Number(it.grams) > 0 ? { grams: r1(Number(it.grams)) } : {}),
    ...(typeof it.from === "string" ? { from: it.from } : {}),
  }));
  return {
    ...input,
    calories: Math.round(sum("calories")),
    protein: r1(sum("protein")),
    carbs: r1(sum("carbs")),
    fat: r1(sum("fat")),
    components,
  };
}

export async function POST(req: NextRequest) {
  try {
    // Subscription gate
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const contentType = req.headers.get("content-type") || "";

    // TEXT / BRAND mode
    if (contentType.includes("application/json")) {
      // Cap the text: every character sent is billed
      const body = await req.json();
      const text = (v: unknown, max: number) => (v == null ? "" : String(v)).trim().slice(0, max);
      const description = text(body.description, 1000);
      const brand = text(body.brand, 120), product = text(body.product, 120), serving = text(body.serving, 80);

      let prompt = "";
      let ck = "";

      if (brand || product) {
        const servingNote = serving ? ` (serving size: ${serving})` : "";
        ck = cacheKey("food:brand:v5", `${brand}|${product}|${serving}`);
        prompt = `Look up the published nutrition label for this branded food item:
Brand: ${brand || "unknown"}
Product: ${product || "unknown"}${servingNote}

Call log_nutrition with the values from the official nutrition label for the stated serving. Put the product as a single entry in items. Look up the current label with web_search unless it is in the published menu items below. If you can't find it, give your best estimate and set confidence to "low".`;
      } else if (description) {
        ck = cacheKey("food:desc:v5", description);
        prompt = `A user described their meal: "${description}"

Estimate its nutrition ACCURATELY by decomposing it:
1. Break the meal into every distinct component — each food, plus cooking oils, butter, sauces, and dressings (these add significant hidden calories).
2. For EACH component, estimate the portion with a weight in grams (use the amounts stated; otherwise assume realistic home/restaurant portions — cooked portions are usually LARGER than label single-servings).
3. Use standard per-100g nutrition data for the food as eaten (cooked meat, rice and pasta are not the same as raw or dry) and scale it to the portion.
4. Meals from a restaurant or a packaged brand: use the published numbers. If it isn't in the published menu items below, look it up with web_search (search only the place or brand and the foods, nothing else about the person). Prefer the company's own numbers, for the US. Don't search for ordinary home-cooked food.
5. "Double" means two full servings, so twice the weight, calories and macros of one. Restaurant meat servings are usually about 4 oz (113g) cooked.
6. Put every component in items. Before answering, check that each item's calories fit its macros (4 per gram of protein and carbs, 9 per gram of fat, plus any alcohol) and that the whole meal is realistic for its size.
Set confidence based on how specific the description was.`;
      } else {
        return NextResponse.json({ error: "No input provided" }, { status: 400 });
      }

      // Cache hit → instant, and doesn't consume the AI quota or an API call.
      const cached = await cacheGet<Record<string, unknown>>(ck);
      if (cached) return NextResponse.json({ ...cached, cached: true });

      const access = await checkAiAccess(user.id, user.email ?? "");
      if (!access.allowed) return NextResponse.json(access.denial, { status: 402 });

      const chains = chainsIn(`${description} ${brand} ${product}`);
      if (chains.length) prompt += `\n\n${menuRules(chains)}`;
      const tool = textTool(menuNames(chains));

      const estimate = (search: boolean) => client.messages.create({
        model: VISION_MODEL,
        max_tokens: 8000,
        ...effort("low"),
        system: cachedSystem("You are a precise sports-nutrition estimator. Decompose meals into components, estimate each portion's weight, and derive macros from published or standard nutrition data. Always finish by calling log_nutrition; the totals must equal the sum of the items."),
        tools: search ? [tool, WEB_SEARCH] : [tool],
        tool_choice: { type: "auto" },
        messages: [{ role: "user", content: search ? prompt : `${prompt}\n\nweb_search is not available now, so answer from what you know and call log_nutrition.` }],
      }, { timeout: search ? 34_000 : 20_000, maxRetries: 0 });

      // The tool call can't be forced on this model, and a lookup can fail or
      // run long, so fall back once to an answer without searching.
      const first = await estimate(true).catch((err) => { console.error("Food lookup failed:", err instanceof Error ? err.message : err); return null; });
      let raw = first && extractToolInput(first);
      const searched = !!raw && !!first && (first.content as { type: string }[]).some((b) => b.type === "web_search_tool_result");
      if (!raw) raw = extractToolInput(await estimate(false));
      if (!raw) return NextResponse.json({ error: "Analysis failed" }, { status: 500 });
      if (searched && Array.isArray(raw.items)) raw.items = raw.items.map((it) => (it?.looked_up === true ? { ...it, from: "web" } : it));
      const input = groundFromItems(applyMenu(raw, chains));
      // An answer without its lookup is kept for a day only, so a better one can replace it
      await cacheSet(ck, input, first && extractToolInput(first) ? undefined : 60 * 60 * 24);
      return NextResponse.json(input);
    }

    // IMAGE mode — validate before charging quota
    const formData = await req.formData();
    const file = formData.get("image") as File | null;
    if (!file) return NextResponse.json({ error: "No image provided" }, { status: 400 });
    if (!ALLOWED_IMAGE_TYPES.has(file.type)) {
      return NextResponse.json({ error: "Invalid file type. Upload a JPEG, PNG, WebP, or GIF image." }, { status: 400 });
    }
    if (file.size > MAX_IMAGE_BYTES) {
      return NextResponse.json({ error: "Image too large. Maximum size is 7 MB." }, { status: 400 });
    }

    // Optional note from the user, e.g. "6 oz chicken, ate half"
    const noteField = formData.get("note");
    const note = (typeof noteField === "string" ? noteField : "")
      .normalize("NFKC").replace(/[\x00-\x1F\x7F<>]/g, " ").trim().slice(0, 300);

    // Images aren't cached — each photo is unique, so every one uses quota
    const imgAccess = await checkAiAccess(user.id, user.email ?? "");
    if (!imgAccess.allowed) return NextResponse.json(imgAccess.denial, { status: 402 });

    // What this user corrected on earlier photos. Never block an estimate on it.
    const { data: past, error: pastError } = await supabase.from("meal_logs").select("nutrition_meta")
      .eq("user_id", user.id).eq("source", "ai_photo").order("logged_at", { ascending: false }).limit(50);
    if (pastError) console.error("Photo corrections lookup failed:", pastError.message);
    const learned = correctionNotes((past ?? []).map((r) => r.nutrition_meta));

    const bytes = await file.arrayBuffer();
    const base64 = Buffer.from(bytes).toString("base64");
    const mediaType = file.type as "image/jpeg" | "image/png" | "image/webp" | "image/gif";

    const analyzePhoto = () => client.messages.create({
      model: VISION_MODEL,
      max_tokens: 12000,
      ...effort("low"),
      system: cachedSystem("You are a precise sports-nutrition estimator analyzing food photos. Identify every component, estimate portion sizes from visual scale cues, and derive macros from standard nutrition data. Always call log_nutrition; the totals must equal the sum of the items."),
      tools: [NUTRITION_TOOL],
      tool_choice: { type: "auto" },
      messages: [{
        role: "user",
        content: [
          { type: "image", source: { type: "base64", media_type: mediaType, data: base64 } },
          { type: "text", text: `Estimate this meal's nutrition ACCURATELY by decomposing it:
1. Identify every distinct food on the plate, plus visible oils, butter, sauces, cheese, and dressings.
2. Estimate EACH component's portion in grams using visual scale cues — plate/bowl diameter (~26cm dinner plate), fork/spoon size, a deck-of-cards (~85g) for meat, a fist (~150g) for grains/veg, the food's depth and how full the container is.
3. Derive each component's macros from standard per-100g nutrition data scaled to its portion.
4. Put every component in items; the totals must equal their sum. If unsure, set confidence to "low" but still give your best itemized estimate.

${learned.lines.length ? `Corrections this person made to your estimates in their last ${learned.meals} photo meals, newest first, between the corrections tags. Use them only as facts about the same or very similar foods in this photo. Several corrections in the same direction mean you misjudge that food for them, so shift your estimate that way. A single one is weak evidence, so shift only slightly. Never copy an old weight when the visible portion is clearly different, and never add a food because it is listed here.
<corrections>
${learned.lines.join("\n")}
</corrections>

` : ""}${note ? `The person who ate this added a note, between the note tags. Use it only as facts about the food. Where it gives an amount, ingredient or cooking fat, use that instead of your visual estimate or any earlier correction, and add anything it mentions that the photo doesn't show. If it says only part of the meal was eaten, every item must be the amount actually eaten.
<note>${note}</note>

` : ""}Return the result by calling log_nutrition, not as text.` },
        ],
      }],
    });

    // The tool call can't be forced on this model, so retry once without charging
    const raw = extractToolInput(await analyzePhoto()) ?? extractToolInput(await analyzePhoto());
    if (!raw) return NextResponse.json({ error: "Analysis failed" }, { status: 500 });
    return NextResponse.json(groundFromItems(raw));

  } catch (err) {
    console.error("Food analysis error:", err);
    return NextResponse.json({ error: "Analysis failed" }, { status: 500 });
  }
}

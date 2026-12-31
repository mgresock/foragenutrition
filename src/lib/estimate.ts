import Anthropic from "@anthropic-ai/sdk";
import { FAST_MODEL } from "@/lib/ai";
import { applyMenu, chainsIn, menuNames, menuRules } from "@/lib/restaurants";

// Turns a described meal or a branded product into calories and macros.

// Tool schema — Claude fills typed parameters instead of generating free-form JSON.
// This is far more consistent than text generation for numeric values.
export const NUTRITION_TOOL: Anthropic.Tool = {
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
export const cachedSystem = (text: string): Anthropic.TextBlockParam[] => [{ type: "text", text, cache_control: { type: "ephemeral" } }];

export function extractToolInput(response: Anthropic.Message): Record<string, unknown> | null {
  if (response.stop_reason !== "tool_use") return null; // cut off mid-call
  const block = response.content.find((b) => b.type === "tool_use");
  if (!block || block.type !== "tool_use") return null;
  return block.input as Record<string, unknown>;
}

// Ground the macro totals in the per-item breakdown: recompute calories/protein/
// carbs/fat as the SUM of the items the model itemized (rather than trusting a
// holistic guess), and expose the breakdown as `components` for the UI.
export function groundFromItems(input: Record<string, unknown>): Record<string, unknown> {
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

export interface FoodText { description: string; brand: string; product: string; serving: string }
export interface EstimateOptions { model: string; effort: "low" | "medium" | "high"; search: boolean }
// Measured 2026-12-31 on 14 meals with known numbers: this was as accurate as
// Sonnet 5.6 (0-3% off, see CLAUDE.md) at about a sixth of the cost.
export const DEFAULT_ESTIMATE: EstimateOptions = { model: FAST_MODEL, effort: "low", search: true };

export function foodPrompt({ description, brand, product, serving }: FoodText): string {
  if (brand || product) {
    const servingNote = serving ? ` (serving size: ${serving})` : "";
    return `Look up the published nutrition label for this branded food item:
Brand: ${brand || "unknown"}
Product: ${product || "unknown"}${servingNote}

Call log_nutrition with the values from the official nutrition label for the stated serving. Put the product as a single entry in items. Look up the current label with web_search unless it is in the published menu items below. If you can't find it, give your best estimate and set confidence to "low".`;
  }
  return `A user described their meal: "${description}"

Estimate its nutrition ACCURATELY by decomposing it:
1. Break the meal into every distinct component — each food, plus cooking oils, butter, sauces, and dressings (these add significant hidden calories).
2. For EACH component, estimate the portion with a weight in grams (use the amounts stated; otherwise assume realistic home/restaurant portions — cooked portions are usually LARGER than label single-servings).
3. Use standard per-100g nutrition data for the food as eaten (cooked meat, rice and pasta are not the same as raw or dry) and scale it to the portion.
4. Meals from a restaurant or a packaged brand: use the published numbers. If it isn't in the published menu items below, look it up with web_search (search only the place or brand and the foods, nothing else about the person). Prefer the company's own numbers, for the US. Don't search for ordinary home-cooked food.
   Foods and combos covered by the published menu items below never need a search, even when you know a total for the combo: list the menu items it is made of. Search only for foods that list doesn't cover.
   When a search gives the calories and macros of the whole menu item or product, make that item ONE entry with exactly those numbers, times how many they had. Don't split it into ingredients and don't change it to fit the macros. If sources disagree, use the number most of them give. Only split a meal when no number for the whole item can be found, or when they built it from parts. If they left out something the published version includes, such as cheese or sauce, start from the published item and subtract that part.
5. "Double" means two full servings, so twice the weight, calories and macros of one. Restaurant meat servings are usually about 4 oz (113g) cooked.
6. Put every component in items. Before answering, check that the calories of each item you estimated yourself fit its macros (4 per gram of protein and carbs, 9 per gram of fat, plus any alcohol) and that the whole meal is realistic for its size.
Set confidence based on how specific the description was.`;
}

export async function estimateText(client: Anthropic, food: FoodText, options: EstimateOptions = DEFAULT_ESTIMATE) {
  const chains = chainsIn(`${food.description} ${food.brand} ${food.product}`);
  const prompt = foodPrompt(food) + (chains.length ? `\n\n${menuRules(chains)}` : "");
  const tool = textTool(menuNames(chains));
  const usage: unknown[] = [];

  const ask = async (search: boolean) => {
    const response = await client.messages.create({
      model: options.model,
      max_tokens: 8000,
      ...({ output_config: { effort: options.effort } }),
      system: cachedSystem("You are a precise sports-nutrition estimator. Decompose meals into components, estimate each portion's weight, and derive macros from published or standard nutrition data. Always finish by calling log_nutrition; the totals must equal the sum of the items."),
      tools: search ? [tool, WEB_SEARCH] : [tool],
      tool_choice: { type: "auto" },
      messages: [{ role: "user", content: search ? prompt : `${prompt}\n\nweb_search is not available now, so answer from what you know and call log_nutrition.` }],
    }, { timeout: search ? 34_000 : 20_000, maxRetries: 0 });
    usage.push(response.usage);
    return response;
  };

  // A lookup can fail or run long, and the tool call isn't forced, so fall back
  // once to an answer without searching.
  let first: Anthropic.Message | null = null;
  let problem: string | null = null;
  if (options.search) first = await ask(true).catch((err) => {
    problem = err instanceof Error ? err.message : String(err);
    console.error("Food lookup failed:", problem);
    return null;
  });
  let raw = first && extractToolInput(first);
  const searched = !!raw && !!first && (first.content as { type: string }[]).some((b) => b.type === "web_search_tool_result");
  const fellBack = options.search && !raw;
  if (!raw) raw = extractToolInput(await ask(false));
  if (!raw) return { result: null, searched, fellBack, problem, usage };
  if (searched && Array.isArray(raw.items)) raw.items = raw.items.map((it) => (it?.looked_up === true ? { ...it, from: "web" } : it));
  return { result: groundFromItems(applyMenu(raw, chains)), searched, fellBack, problem, usage };
}

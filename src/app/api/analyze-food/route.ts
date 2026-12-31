import { NUTRITION_TOOL, cachedSystem, estimateText, extractToolInput, groundFromItems } from "@/lib/estimate";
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

      if (!brand && !product && !description) return NextResponse.json({ error: "No input provided" }, { status: 400 });
      const ck = brand || product ? cacheKey("food:brand:v5", `${brand}|${product}|${serving}`) : cacheKey("food:desc:v5", description);

      // Cache hit → instant, and doesn't consume the AI quota or an API call.
      const cached = await cacheGet<Record<string, unknown>>(ck);
      if (cached) return NextResponse.json({ ...cached, cached: true });

      const access = await checkAiAccess(user.id, user.email ?? "");
      if (!access.allowed) return NextResponse.json(access.denial, { status: 402 });

      const { result, fellBack } = await estimateText(client, { description, brand, product, serving });
      if (!result) return NextResponse.json({ error: "Analysis failed" }, { status: 500 });
      // An answer without its lookup is kept for a day only, so a better one can replace it
      await cacheSet(ck, result, fellBack ? 60 * 60 * 24 : undefined);
      return NextResponse.json(result);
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

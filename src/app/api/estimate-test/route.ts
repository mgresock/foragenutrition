import { createHash, timingSafeEqual } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import Anthropic from "@anthropic-ai/sdk";
import { FAST_MODEL, VISION_MODEL } from "@/lib/ai";
import { estimateText } from "@/lib/estimate";

// TEMPORARY: compares estimate settings on a Vercel preview. Never merge this.
// Off in production, needs a random token, and stops working by itself.
const TOKEN_SHA256 = "97576f0b86d3dfa831150b69269ac4e98e6d5eb53a90fa52b966b631cc6f6929";
const EXPIRES = 1798718008959;
const MODELS: Record<string, string> = { haiku: FAST_MODEL, sonnet: VISION_MODEL };
let left = 150;

export const maxDuration = 60;

export async function POST(req: NextRequest) {
  const given = createHash("sha256").update(req.headers.get("x-test-token") ?? "").digest();
  if (process.env.VERCEL_ENV === "production" || Date.now() > EXPIRES || !timingSafeEqual(given, Buffer.from(TOKEN_SHA256, "hex")))
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  if (left-- <= 0) return NextResponse.json({ error: "Used up" }, { status: 429 });
  const b = await req.json();
  const model = MODELS[b.model], effort = (["low", "medium", "high"] as const).find((e) => e === b.effort);
  if (!model || !effort) return NextResponse.json({ error: "Bad options" }, { status: 400 });
  const text = (v: unknown) => String(v ?? "").slice(0, 300);
  const started = Date.now();
  try {
    const out = await estimateText(new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY }),
      { description: text(b.description), brand: text(b.brand), product: text(b.product), serving: text(b.serving) },
      { model, effort, search: b.search === true });
    return NextResponse.json({ ...out, ms: Date.now() - started });
  } catch (err) {
    return NextResponse.json({ error: err instanceof Error ? err.message.slice(0, 300) : "failed", ms: Date.now() - started }, { status: 500 });
  }
}

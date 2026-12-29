import type Anthropic from "@anthropic-ai/sdk";

// Model for every text feature (and restaurant menu photos).
export const FAST_MODEL = "claude-haiku-5-5";

// This model thinks before free-form replies, and thinking counts toward
// max_tokens, so leave headroom. Forced tool calls skip thinking. Spread into a
// request; the installed SDK's types predate `output_config`.
export const effort = (level: "low" | "medium") => ({ output_config: { effort: level } });

// Find text by type: a reply can start with a thinking block, so content[0]
// isn't reliably the answer.
export function replyText(response: Anthropic.Message): string {
  return response.content.map((b) => (b.type === "text" ? b.text : "")).join("");
}

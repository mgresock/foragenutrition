import type Anthropic from "@anthropic-ai/sdk";

// Model for text features (and restaurant menu photos), except food estimates.
export const FAST_MODEL = "claude-haiku-5-5";

// Model for food estimates (photo and text) and receipts. It always thinks and rejects a forced
// tool_choice ("any"/"tool"), so use "auto" and check that the tool was called.
export const VISION_MODEL = "claude-sonnet-5-6";

// Thinking counts toward max_tokens, so leave headroom. On FAST_MODEL, forced
// tool calls skip thinking. Spread into a request; the installed SDK's types
// predate `output_config`.
export const effort = (level: "low") => ({ output_config: { effort: level } });

// Find text by type: a reply can start with a thinking block, so content[0]
// isn't reliably the answer.
export function replyText(response: Anthropic.Message): string {
  return response.content.map((b) => (b.type === "text" ? b.text : "")).join("");
}

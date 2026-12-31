import { adminSupabase } from "./supabase/admin";
import { AI_DAILY_LIMIT, aiDailyLimiter } from "./ratelimit";

export const DEV_EMAILS = ["mcgresock@gmail.com"];
export const FREE_MONTHLY_LIMIT = 15;

export type Tier = "free" | "pro";

export async function getUserTier(userId: string, email: string): Promise<Tier> {
  if (DEV_EMAILS.includes(email.toLowerCase())) return "pro";
  const { data } = await adminSupabase
    .from("profiles")
    .select("subscription_tier")
    .eq("id", userId)
    .single();
  return (data?.subscription_tier as Tier) ?? "free";
}

export interface AiAccess {
  allowed: boolean;
  tier: Tier;
  remaining: number | null;
  denial: { error: string; upgrade: boolean; remaining: 0 }; // body to send with a 402 when not allowed
}

// Call this before every AI request. Free accounts get FREE_MONTHLY_LIMIT a
// month and Pro gets AI_DAILY_LIMIT a day. Throws if usage can't be counted,
// so a database problem never hands out free requests.
export async function checkAiAccess(userId: string, email: string): Promise<AiAccess> {
  const tier = await getUserTier(userId, email);
  const monthly = { error: "Monthly AI limit reached. Upgrade to Pro for more.", upgrade: true, remaining: 0 } as const;
  const daily = { error: `You've reached today's limit of ${AI_DAILY_LIMIT} AI requests. Try again tomorrow.`, upgrade: false, remaining: 0 } as const;

  let remaining: number | null = null;
  if (tier === "free") {
    const now = new Date();
    const monthStart = new Date(now.getFullYear(), now.getMonth(), 1).toISOString();
    // Counts atomically, so a burst can't slip past the limit
    const count = async () => {
      const { data, error } = await adminSupabase.rpc("increment_ai_usage", {
        p_user_id: userId, p_month_start: monthStart, p_limit: FREE_MONTHLY_LIMIT,
      });
      const row = Array.isArray(data) ? (data[0] as { allowed: boolean; used: number | null } | undefined) : undefined;
      if (error || !row) throw new Error("AI usage could not be counted");
      return row;
    };
    let row = await count();
    if (row.used == null) {
      // Some older accounts have no profile row, so nothing was counted
      const { error } = await adminSupabase.from("profiles").upsert({ id: userId }, { onConflict: "id", ignoreDuplicates: true });
      if (error) throw new Error("AI usage could not be counted");
      row = await count();
      if (row.used == null) throw new Error("AI usage could not be counted");
    }
    if (!row.allowed) return { allowed: false, tier, remaining: 0, denial: monthly };
    remaining = Math.max(0, FREE_MONTHLY_LIMIT - (row.used ?? 0));
  } else {
    // Like the other limiters, let requests through if Redis is unavailable
    const day = await aiDailyLimiter?.limit(userId).catch((err) => { console.error("AI daily limiter unavailable:", err); return null; });
    if (day && !day.success) return { allowed: false, tier, remaining: 0, denial: daily };
  }
  return { allowed: true, tier, remaining, denial: monthly };
}

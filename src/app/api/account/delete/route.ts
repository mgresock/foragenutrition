import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { getStripe } from "@/lib/stripe";
import { adminSupabase } from "@/lib/supabase/admin";

// Permanently delete the signed-in user's account. Deleting the auth user
// cascades all their rows (FK on delete cascade) including the profile.
export async function POST() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  // Cancel billing first. Once the profile is gone we no longer know the Stripe
  // customer, and they'd keep being charged. If this fails, delete nothing.
  try {
    const { data: profile, error: profileError } = await adminSupabase
      .from("profiles").select("stripe_customer_id").eq("id", user.id).maybeSingle();
    if (profileError) throw profileError;
    if (profile?.stripe_customer_id) {
      const stripe = getStripe();
      const { data: subs } = await stripe.subscriptions.list({
        customer: profile.stripe_customer_id, status: "all", limit: 100,
      });
      for (const sub of subs) {
        if (sub.status !== "canceled" && sub.status !== "incomplete_expired") await stripe.subscriptions.cancel(sub.id);
      }
    }
  } catch (err) {
    // A customer Stripe no longer knows has nothing to cancel
    if ((err as { code?: string })?.code !== "resource_missing") {
      console.error("Account delete — subscription cancel failed:", err);
      return NextResponse.json(
        { error: "Could not cancel your subscription, so nothing was deleted. Try again or contact support." },
        { status: 502 }
      );
    }
  }

  const { error } = await adminSupabase.auth.admin.deleteUser(user.id);
  if (error) {
    console.error("Account delete error:", error);
    return NextResponse.json({ error: "Could not delete account. Contact support." }, { status: 500 });
  }
  return NextResponse.json({ ok: true });
}

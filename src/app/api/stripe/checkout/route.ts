import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { adminSupabase } from "@/lib/supabase/admin";
import { getStripe, STRIPE_PRICES } from "@/lib/stripe";

export async function POST(req: NextRequest) {
  try {
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const { plan, trial } = await req.json() as { plan: "monthly" | "yearly"; trial?: boolean };
    const priceId = plan === "yearly" ? STRIPE_PRICES.yearly : STRIPE_PRICES.monthly;

    const { data: profile } = await supabase
      .from("profiles")
      .select("stripe_customer_id")
      .eq("id", user.id)
      .single();

    const stripe = getStripe();
    let customerId = profile?.stripe_customer_id as string | undefined;
    if (!customerId) {
      const customer = await stripe.customers.create({
        email: user.email,
        metadata: { supabase_user_id: user.id },
      });
      customerId = customer.id;
      // Use service role — `stripe_customer_id` is locked from the authenticated
      // role (column-level REVOKE) to prevent client-side billing tampering.
      await adminSupabase.from("profiles").update({ stripe_customer_id: customerId }).eq("id", user.id);
    }

    // Use configured site URL — never trust the Origin request header (spoofable)
    const origin = process.env.NEXT_PUBLIC_SITE_URL?.replace(/\/$/, "") ?? "http://localhost:3000";

    // One trial per customer, and never a second concurrent subscription.
    const { data: subs } = await stripe.subscriptions.list({ customer: customerId, status: "all", limit: 100 });
    if (subs.some((s) => ["active", "trialing", "past_due", "unpaid", "paused"].includes(s.status))) {
      const portal = await stripe.billingPortal.sessions.create({
        customer: customerId,
        return_url: `${origin}/dashboard/settings/billing`,
      });
      return NextResponse.json({ url: portal.url });
    }
    const trialEligible = subs.every((s) => s.status === "incomplete_expired" || s.status === "incomplete");

    const session = await stripe.checkout.sessions.create({
      customer: customerId,
      mode: "subscription",
      line_items: [{ price: priceId, quantity: 1 }],
      success_url: `${origin}/dashboard/settings/billing?success=true`,
      cancel_url: `${origin}/dashboard/settings/billing?canceled=true`,
      ...(trial && trialEligible && { subscription_data: { trial_period_days: 7 } }),
    });

    return NextResponse.json({ url: session.url });
  } catch (err) {
    console.error("Stripe checkout error:", err);
    return NextResponse.json({ error: "Failed to create checkout session" }, { status: 500 });
  }
}

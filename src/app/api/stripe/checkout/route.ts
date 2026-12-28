import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { adminSupabase } from "@/lib/supabase/admin";
import { getStripe, STRIPE_PRICES } from "@/lib/stripe";

import {billingState, pendingSessions, origin, withBillingLock} from "@/lib/billing";

export async function POST(req: NextRequest) {
  try {
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const { plan, trial = false } = await req.json();
    if ((plan !== "yearly" && plan !== "monthly") || typeof trial !== "boolean")
      return NextResponse.json({ error: "Select monthly or annual billing." }, { status: 400 });
    const priceId = plan === "yearly" ? STRIPE_PRICES.yearly : STRIPE_PRICES.monthly;
    return await withBillingLock(user.id, async () => {
      const { data: profile, error } = await supabase.from("profiles")
        .select("stripe_customer_id,subscription_tier").eq("id",user.id).single();
      if (error || !profile) throw new Error("Profile unavailable");
      const stripe = getStripe();
      const price = await stripe.prices.retrieve(priceId);
      if (!price.active || price.currency !== "usd" || price.unit_amount !== (plan === "monthly" ? 799 : 6999)
          || price.recurring?.interval !== (plan === "monthly" ? "month" : "year") || price.recurring.interval_count !== 1)
        throw new Error("Plan configuration mismatch");
      let customer = profile.stripe_customer_id as string;
      if (!customer) {
        if (profile.subscription_tier === "pro") return NextResponse.json({error: "You already have Pro."},{status:409});
        customer = (await stripe.customers.create({email:user.email,metadata:{supabase_user_id:user.id}},
          {idempotencyKey:"forage-customer-"+user.id})).id;
        const saved = await adminSupabase.from("profiles").update({stripe_customer_id:customer})
          .eq("id",user.id).is("stripe_customer_id",null).select("id").single();
        if (saved.error || saved.data?.id !== user.id) throw new Error("Customer mapping failed");
      }
      const billing = origin + "/dashboard/settings/billing";
      const intent = price.id + (trial ? "-trial" : "-paid");
      const sessions = await pendingSessions(customer);
      const match = sessions.find(s => s.metadata?.intent === intent && s.url);
      for (const s of sessions) if (s !== match) await stripe.checkout.sessions.expire(s.id);
      const state = await billingState(customer);
      if (state.open.length) {
        if (match) await stripe.checkout.sessions.expire(match.id);
        const portal = await stripe.billingPortal.sessions.create({customer,return_url:billing});
        return NextResponse.json({url:portal.url});
      }
      if (trial && !state.eligible)
        return NextResponse.json({error:"Your trial has already been used. Choose a paid plan to continue."},{status:409});
      if (match) return NextResponse.json({url:match.url});
      const session = await stripe.checkout.sessions.create({
        customer, mode:"subscription", metadata:{intent}, client_reference_id:user.id,
        line_items:[{price:price.id,quantity:1}], success_url:billing+"?success=true",
        cancel_url:billing+"?canceled=true", ...(trial && {subscription_data:{trial_period_days:7}})
      });
      return NextResponse.json({url:session.url});
    });
  } catch (err) {
    console.error("Stripe checkout error:", err);
    return NextResponse.json({ error: "Failed to create checkout session" }, { status: 500 });
  }
}

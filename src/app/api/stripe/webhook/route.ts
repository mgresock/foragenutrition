import { NextRequest, NextResponse } from "next/server";
import { getStripe } from "@/lib/stripe";
import { adminSupabase } from "@/lib/supabase/admin";
import Stripe from "stripe";

// Throws on a DB error so the webhook returns 500 and Stripe retries. Returning
// 200 here would silently lose the event (paid but still on Free).
async function updateProfile(
  customerId: string,
  fields: { subscription_tier: "free" | "pro"; stripe_subscription_id?: string | null }
) {
  const { error } = await adminSupabase
    .from("profiles")
    .update(fields)
    .eq("stripe_customer_id", customerId);
  if (error) throw new Error(`Profile update failed: ${error.message}`);
}

const setTier = (customerId: string, tier: "free" | "pro") =>
  updateProfile(customerId, { subscription_tier: tier });

export async function POST(req: NextRequest) {
  const body = await req.text();
  const sig = req.headers.get("stripe-signature");
  if (!sig) return NextResponse.json({ error: "No signature" }, { status: 400 });

  let event: Stripe.Event;
  try {
    event = getStripe().webhooks.constructEvent(body, sig, process.env.STRIPE_WEBHOOK_SECRET!);
  } catch {
    return NextResponse.json({ error: "Invalid signature" }, { status: 400 });
  }

  switch (event.type) {
    case "checkout.session.completed": {
      const session = event.data.object as Stripe.Checkout.Session;
      const customerId = session.customer as string;
      if (customerId) {
        await updateProfile(customerId, { subscription_tier: "pro", stripe_subscription_id: session.subscription as string });
      }
      break;
    }

    case "customer.subscription.updated": {
      const sub = event.data.object as Stripe.Subscription;
      const tier = sub.status === "active" || sub.status === "trialing" ? "pro" : "free";
      await setTier(sub.customer as string, tier);
      break;
    }

    case "customer.subscription.deleted": {
      const sub = event.data.object as Stripe.Subscription;
      await updateProfile(sub.customer as string, { subscription_tier: "free", stripe_subscription_id: null });
      break;
    }

    // Successful renewal — keep tier confirmed as pro
    case "invoice.paid": {
      const invoice = event.data.object as Stripe.Invoice;
      if (invoice.customer) await setTier(invoice.customer as string, "pro");
      break;
    }

    // Payment failed — downgrade to free
    case "invoice.payment_failed": {
      const invoice = event.data.object as Stripe.Invoice;
      if (invoice.customer) await setTier(invoice.customer as string, "free");
      break;
    }
  }

  return NextResponse.json({ received: true });
}

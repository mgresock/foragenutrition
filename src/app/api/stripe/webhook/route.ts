import { NextRequest, NextResponse } from "next/server";
import { getStripe } from "@/lib/stripe";
import { adminSupabase } from "@/lib/supabase/admin";
import Stripe from "stripe";

import {reconcile} from "@/lib/billing";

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
    case "checkout.session.completed":
    case "customer.subscription.created":
    case "customer.subscription.updated":
    case "customer.subscription.deleted":
    case "invoice.paid":
    case "invoice.payment_failed": {
      const customer = event.data.object.customer;
      if (!customer) return NextResponse.json({error:"No customer"}, {status:400});
      try {
        await reconcile(typeof customer === "string" ? customer : customer.id);
      } catch {
        console.error("Subscription sync failed",event.id);
        return NextResponse.json({error:"Subscription sync failed"}, {status:500});
      }
    }
  }
  return NextResponse.json({ received: true });
}

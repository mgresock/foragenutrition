import { NextResponse } from "next/server";
import { getStripe, STRIPE_PRICES } from "./stripe";
import { adminSupabase } from "./supabase/admin";

export const origin = process.env.VERCEL_ENV === "production"
  ? "https://foragenutrition.vercel.app"
  : process.env.NEXT_PUBLIC_SITE_URL?.replace(/\/$/, "") || "http://localhost:3000";

export async function withBillingLock(id: string, run: () => Promise<NextResponse>) {
  const token = crypto.randomUUID();
  const { data, error } = await adminSupabase.rpc("acquire_billing_lock", { p_user: id, p_token: token });
  if (error) throw error;
  if (!data) return NextResponse.json({error: "Billing is updating. Please retry shortly."}, {status: 409});
  try {
    return await run();
  } finally {
    const {error} = await adminSupabase.from("billing_operations").delete().eq("user_id", id).eq("owner_token", token);
    if (error) console.error("Billing lock will expire automatically", error.code);
  }
}

export async function billingState(customer: string) {
  let eligible = true;
  let active: string | null = null;
  const open: string[] = [];
  for await (const sub of getStripe().subscriptions.list({customer, status: "all", limit: 100})) {
    if (sub.status === "incomplete_expired") continue;
    if (sub.status !== "incomplete") eligible = false;
    if (sub.status !== "canceled") open.push(sub.id);
    if (["active","trialing"].includes(sub.status) &&
        sub.items.data.some(item => Object.values(STRIPE_PRICES).includes(item.price.id))) active = sub.id;
  }
  return { eligible: eligible && !open.length, active, open };
}

export async function pendingSessions(customer: string) {
  const sessions = [];
  for await (const session of getStripe().checkout.sessions.list({ customer, status: "open", limit: 100 })) {
    if (session.mode === "subscription") sessions.push(session);
  }
  return sessions;
}

// Read current subscription state even for duplicate or out-of-order invoice events.
export async function reconcile(customer: string) {
  const state = await billingState(customer);
  const {data, error} = await adminSupabase.from("profiles").update({
    subscription_tier: state.active ? "pro" : "free",
    stripe_subscription_id: state.active,
  }).eq("stripe_customer_id", customer).select("id").single();
  if (error || !data) throw new Error("Billing profile missing or unavailable");
  return state;
}

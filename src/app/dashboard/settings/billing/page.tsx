import { reconcile } from "@/lib/billing";
import { Suspense } from "react";
import { createClient } from "@/lib/supabase/server";
import { redirect } from "next/navigation";
import { BillingContent } from "./BillingContent";

export default async function BillingPage() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/");

  const { data } = await supabase
    .from("profiles")
    .select("subscription_tier, ai_requests_month, stripe_customer_id")
    .eq("id", user.id)
    .single();

  if (!data) throw new Error("Could not load billing profile");
  const state = data.stripe_customer_id ? await reconcile(data.stripe_customer_id).catch(() => null) : null;
  const tier = state ? (state.active ? "pro" : "free") : (data?.subscription_tier as "free" | "pro") ?? "free";
  const aiUsed = data?.ai_requests_month ?? 0;

  return (
    <Suspense>
      <BillingContent tier={tier} aiUsed={aiUsed} eligible={data.stripe_customer_id ? !!state?.eligible : true} linked={!!data.stripe_customer_id} />
    </Suspense>
  );
}

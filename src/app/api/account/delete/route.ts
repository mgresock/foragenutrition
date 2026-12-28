import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import {billingState,pendingSessions,withBillingLock} from "@/lib/billing";
import { getStripe } from "@/lib/stripe";
import { adminSupabase } from "@/lib/supabase/admin";

// Permanently delete the signed-in user's account. Deleting the auth user
// cascades all their rows (FK on delete cascade) including the profile.
export async function POST() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  try {
    return await withBillingLock(user.id,async () => {
      const {data,error} = await adminSupabase.from("profiles").select("stripe_customer_id").eq("id",user.id).single();
      if (error || !data) throw new Error("Billing profile unavailable");
      const customer = data.stripe_customer_id;
      if (customer) {
        const stripe = getStripe();
        for (const session of await pendingSessions(customer)) await stripe.checkout.sessions.expire(session.id);
        for (const id of (await billingState(customer)).open) await stripe.subscriptions.cancel(id);
        if ((await billingState(customer)).open.length) throw new Error("Subscription still open");
      }
      for (const bucket of ["avatars","receipt-images","food-photos"]) {
        const store = adminSupabase.storage.from(bucket);
        async function clear(prefix:string) {
          while (true) {
            const page = await store.list(prefix,{limit:100});
            if (page.error) throw page.error;
            if (!page.data.length) break;
            const files = [];
            for (const item of page.data) {
              const path = prefix+"/"+item.name;
              if (!item.id) await clear(path);
              else files.push(path);
            }
            if (files.length) {
              const result = await store.remove(files);
              if (result.error || !result.data.length) throw new Error("Could not remove uploads");
            }
          }
        }
        await clear(user.id);
      }
      const deleted = await adminSupabase.auth.admin.deleteUser(user.id);
      if (deleted.error) throw deleted.error;
      return NextResponse.json({ ok: true });
    });
  } catch {
    return NextResponse.json({error:"Account deletion was interrupted. Check billing and retry or contact support."},{status:502});
  }
}

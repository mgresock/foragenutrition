import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

// Download-all: returns the signed-in user's data as a JSON attachment.
// RLS scopes every read to their own rows.
export async function GET() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const out: Record<string, unknown> = {
    exported_at: new Date().toISOString(), user_id: user.id, email: user.email,
  };

  const { data: profile, error } = await supabase.from("profiles")
    .select("display_name, avatar_url, created_at, friend_code, subscription_tier").eq("id", user.id).single();
  const failed = () => NextResponse.json({error:"Could not complete your export. Please retry."},{status:503});
  if (error || !profile) return failed();
  out.profile = profile;
  const tables:Record<string,string> = {
    onboarding:"*", meal_logs:"*", water_logs:"*", supplements:"*", weight_logs:"*", foods:"*", meal_templates:"*",
    receipts:"*,receipt_items(*)", grocery_lists:"*,grocery_items(*)", saved_grocery_lists:"*", friendships:"*", group_members:"*",
    nutrition_groups:"id,name,created_at", push_subscriptions:"id,created_at", whoop_connections:"id,created_at,updated_at",
  };
  for (const [table,cols] of Object.entries(tables)) {
    const rows:unknown[] = [];
    for (;;) {
      const query = supabase.from(table).select(cols).order("id").range(rows.length, rows.length+249);
      const {data,error} = await (table === "friendships" ? query.or("requester_id.eq."+user.id+",addressee_id.eq."+user.id)
        : query.eq(table === "nutrition_groups" ? "created_by" : "user_id", user.id));
      if (error || !data) return failed();
      rows.push(...data);
      if (data.length<250) break;
    }
    out[table] = rows;
  }

  return new NextResponse(JSON.stringify(out, null, 2), {
    headers: {
      "Cache-Control":"private, no-store",
      "Content-Type": "application/json",
      "Content-Disposition": `attachment; filename="forage-export-${new Date().toISOString().split("T")[0]}.json"`,
    },
  });
}

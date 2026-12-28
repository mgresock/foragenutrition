import { createServerClient, type CookieOptions } from "@supabase/ssr";
import { cookies } from "next/headers";
import { NextRequest, NextResponse } from "next/server";

export async function GET(request: NextRequest) {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get("code");
  const tokenHash = searchParams.get("token_hash"); // password-reset emails
  const next = searchParams.get("next"); // e.g. /auth/update-password

  if (code || tokenHash) {
    const cookieStore = await cookies();
    const supabase = createServerClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
      {
        cookies: {
          getAll() { return cookieStore.getAll(); },
          setAll(cookiesToSet: { name: string; value: string; options?: CookieOptions }[]) {
            cookiesToSet.forEach(({ name, value, options }) =>
              cookieStore.set(name, value, options)
            );
          },
        },
      }
    );

    const { error } = tokenHash
      ? await supabase.auth.verifyOtp({ type: "recovery", token_hash: tokenHash })
      : await supabase.auth.exchangeCodeForSession(code!);
    if (!error) {
      // If there's an explicit next param (e.g. password reset), use it
      if (next) {
        // Same-origin only — `next` comes from the URL and could point anywhere
        const target = new URL(next, origin);
        return NextResponse.redirect(target.origin === origin ? target : new URL("/dashboard", origin));
      }

      const { data: { user } } = await supabase.auth.getUser();
      if (user) {
        const { data: onboarding } = await supabase
          .from("onboarding")
          .select("completed_at")
          .eq("user_id", user.id)
          .single();
        return NextResponse.redirect(
          new URL(onboarding?.completed_at ? "/dashboard" : "/onboarding/profile", origin)
        );
      }
    }
  }

  return NextResponse.redirect(new URL("/", origin));
}

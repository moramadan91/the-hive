import { NextResponse, type NextRequest } from "next/server";
import { createSupabaseServerClient } from "../../../lib/supabase-server.ts";
import { safeRedirectPath } from "../../../lib/redirect.ts";
import { getSiteOrigin } from "../../../lib/config.ts";

export async function GET(request: NextRequest) {
  const code = request.nextUrl.searchParams.get("code");
  const next = safeRedirectPath(request.nextUrl.searchParams.get("next"));
  const origin = getSiteOrigin() ?? "http://localhost:3210";
  if (code) {
    const supabase = await createSupabaseServerClient();
    if (supabase) {
      const { error } = await supabase.auth.exchangeCodeForSession(code);
      if (!error)
        return NextResponse.redirect(
          `${origin}${next === "/account" ? "/login?joined=1" : next}`,
        );
    }
  }
  return NextResponse.redirect(`${origin}/login`);
}

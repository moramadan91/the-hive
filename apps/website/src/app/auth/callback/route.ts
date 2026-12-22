import { NextResponse, type NextRequest } from "next/server";
import { createSupabaseServerClient } from "../../../lib/supabase-server.ts";
import { safeRedirectPath } from "../../../lib/redirect.ts";
import { getSiteOrigin } from "../../../lib/config.ts";
import { cookieOptions } from "../../../lib/supabase-shared.ts";
export async function GET(request: NextRequest) {
  const p = request.nextUrl.searchParams;
  const next = safeRedirectPath(p.get("next"));
  const origin = getSiteOrigin() ?? "http://localhost:3210";
  const code = p.get("code");
  if (
    p.get("error") === "access_denied" &&
    p.get("error_code") !== "otp_expired"
  )
    return secureRedirect(`${origin}/login?problem=google`);
  if (code) {
    const supabase = await createSupabaseServerClient();
    if (supabase) {
      const { error } = await supabase.auth.exchangeCodeForSession(code);
      if (!error) {
        const response = secureRedirect(
          `${origin}${next === "/account" ? "/login?joined=1" : next}`,
        );
        if (next === "/reset/new")
          response.cookies.set("hive-recovery", "1", {
            ...cookieOptions,
            path: "/reset",
            maxAge: 600,
          });
        return response;
      }
    }
  }
  return secureRedirect(
    `${origin}${next === "/reset/new" ? "/reset?problem=link" : "/login?problem=link"}`,
  );
}
function secureRedirect(url: string) {
  const r = NextResponse.redirect(url);
  r.headers.set("Cache-Control", "no-store");
  r.headers.set("Referrer-Policy", "no-referrer");
  return r;
}

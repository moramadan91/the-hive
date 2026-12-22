import { NextResponse, type NextRequest } from "next/server";
import { createSupabaseServerClient } from "../../../lib/supabase-server.ts";
import { getSiteOrigin } from "../../../lib/config.ts";
import { safeRedirectPath } from "../../../lib/redirect.ts";
import { cookieOptions } from "../../../lib/supabase-shared.ts";
export async function GET(request: NextRequest) {
  const origin = getSiteOrigin() ?? "http://localhost:3210";
  const p = request.nextUrl.searchParams;
  const token = p.get("token_hash");
  const type = p.get("type");
  const allowed = ["email", "signup", "recovery", "email_change"];
  const target =
    type === "recovery" ? "/reset/new" : safeRedirectPath(p.get("next"));
  if (!token || !allowed.includes(type ?? ""))
    return fail(origin, type === "recovery");
  const supabase = await createSupabaseServerClient();
  if (!supabase) return fail(origin, type === "recovery");
  const { error } = await supabase.auth.verifyOtp({
    token_hash: token,
    type: type as "email" | "signup" | "recovery" | "email_change",
  });
  if (error) return fail(origin, type === "recovery");
  const response = NextResponse.redirect(
    new URL(
      type === "signup" && target === "/account" ? "/login?joined=1" : target,
      origin,
    ),
  );
  response.headers.set("Cache-Control", "no-store");
  response.headers.set("Referrer-Policy", "no-referrer");
  if (type === "recovery")
    response.cookies.set("hive-recovery", "1", {
      ...cookieOptions,
      path: "/reset",
      maxAge: 600,
    });
  return response;
}
function fail(origin: string, recovery: boolean) {
  const r = NextResponse.redirect(
    `${origin}${recovery ? "/reset?problem=link" : "/login?problem=link"}`,
  );
  r.headers.set("Cache-Control", "no-store");
  r.headers.set("Referrer-Policy", "no-referrer");
  return r;
}

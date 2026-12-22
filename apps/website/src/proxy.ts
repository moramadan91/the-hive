import { createServerClient, type CookieOptions } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { getSupabaseConfig } from "./lib/config.ts";
import { buildCsp } from "./lib/account.ts";
import { cookieOptions } from "./lib/supabase-shared.ts";
const nonceRoutes = new Set([
  "/login",
  "/signup",
  "/reset",
  "/reset/new",
  "/account",
  "/signed-in",
]);
export async function proxy(request: NextRequest) {
  const nonceRoute = nonceRoutes.has(request.nextUrl.pathname);
  const nonce = nonceRoute
    ? btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(18))))
    : null;
  const requestHeaders = new Headers(request.headers);
  if (nonce)
    requestHeaders.set(
      "Content-Security-Policy",
      buildCsp(nonce, process.env.NODE_ENV !== "production"),
    );
  if (nonce) requestHeaders.set("x-nonce", nonce);
  let response = NextResponse.next({ request: { headers: requestHeaders } });
  if (nonce)
    response.headers.set(
      "Content-Security-Policy",
      buildCsp(nonce, process.env.NODE_ENV !== "production"),
    );
  const config = getSupabaseConfig();
  if (!config) return response;
  const userAgent = request.headers.get("user-agent")?.trim().slice(0, 300);
  const supabase = createServerClient(config.url, config.publishableKey, {
    ...(userAgent ? { global: { headers: { "User-Agent": userAgent } } } : {}),
    cookieOptions,
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll: (
        toSet: { name: string; value: string; options: CookieOptions }[],
        headers?: Record<string, string> | Headers,
      ) => {
        for (const { name, value } of toSet) request.cookies.set(name, value);
        // The page must see the refreshed session, not the one it replaced.
        requestHeaders.set("cookie", request.cookies.toString());
        response = NextResponse.next({ request: { headers: requestHeaders } });
        for (const { name, value, options } of toSet)
          response.cookies.set(name, value, { ...cookieOptions, ...options });
        if (nonce)
          response.headers.set(
            "Content-Security-Policy",
            buildCsp(nonce, process.env.NODE_ENV !== "production"),
          );
        if (headers instanceof Headers)
          headers.forEach((value, key) => response.headers.set(key, value));
        else if (headers)
          for (const [key, value] of Object.entries(headers))
            response.headers.set(key, value);
      },
    },
  });
  // Refresh only; authorization happens in pages via getUser().
  await supabase.auth.getUser();
  return response;
}
export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|app/|updates/).*)"],
};

import { createServerClient, type CookieOptions } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { getSupabaseConfig } from "./lib/config.ts";

export async function proxy(request: NextRequest) {
  let response = NextResponse.next({ request });
  const config = getSupabaseConfig();
  if (!config) return response;
  const supabase = createServerClient(config.url, config.publishableKey, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll: (
        toSet: { name: string; value: string; options: CookieOptions }[],
        headers?: Record<string, string> | Headers,
      ) => {
        for (const { name, value } of toSet) request.cookies.set(name, value);
        response = NextResponse.next({ request });
        for (const { name, value, options } of toSet)
          response.cookies.set(name, value, options);
        if (headers) {
          if (headers instanceof Headers) {
            headers.forEach((value, key) => response.headers.set(key, value));
          } else {
            for (const [key, value] of Object.entries(
              headers as Record<string, string>,
            ))
              response.headers.set(key, value);
          }
        }
      },
    },
  });
  // Refresh only; authorization happens in pages via getUser().
  await supabase.auth.getUser();
  return response;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|app/).*)"],
};

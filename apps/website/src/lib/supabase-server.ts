import { createServerClient } from "@supabase/ssr";
import { cookies, headers } from "next/headers";
import { getSupabaseConfig } from "./config.ts";
import { cookieOptions } from "./supabase-shared.ts";

export async function createSupabaseServerClient() {
  const config = getSupabaseConfig();
  if (!config) return null;
  const store = await cookies();
  const requestHeaders = await headers();
  const userAgent = requestHeaders.get("user-agent")?.trim().slice(0, 300);
  return createServerClient(config.url, config.publishableKey, {
    ...(userAgent ? { global: { headers: { "User-Agent": userAgent } } } : {}),
    cookieOptions,
    cookies: {
      getAll: () => store.getAll(),
      setAll: (toSet) => {
        try {
          for (const { name, value, options } of toSet)
            store.set(name, value, { ...cookieOptions, ...options });
        } catch {
          /* Server Component cookie writes are handled by proxy/actions. */
        }
      },
    },
  });
}

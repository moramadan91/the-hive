"use client";
import { createBrowserClient } from "@supabase/ssr";
import { getSupabaseConfig } from "./config.ts";

export function createSupabaseBrowserClient() {
  const config = getSupabaseConfig({
    NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL,
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY:
      process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
  });
  if (!config) return null;
  return createBrowserClient(config.url, config.publishableKey);
}

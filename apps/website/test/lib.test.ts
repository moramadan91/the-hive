import test from "node:test";
import assert from "node:assert/strict";
import { safeRedirectPath } from "../src/lib/redirect.ts";
import {
  getSiteOrigin,
  getSupabaseConfig,
  getSupabaseOrigin,
  isSupabaseConfigured,
  isUuid,
  validatePassword,
} from "../src/lib/config.ts";

test("safeRedirectPath allows relative paths", () => {
  assert.equal(safeRedirectPath("/account"), "/account");
  assert.equal(
    safeRedirectPath("/account?tab=devices"),
    "/account?tab=devices",
  );
});

test("safeRedirectPath rejects absolute and protocol-relative URLs", () => {
  assert.equal(safeRedirectPath("https://evil.example/account"), "/account");
  assert.equal(safeRedirectPath("//evil.example/account"), "/account");
  assert.equal(safeRedirectPath("/\\evil.example"), "/account");
  assert.equal(safeRedirectPath(null), "/account");
  assert.equal(safeRedirectPath("account"), "/account");
});

test("config detection requires both values", () => {
  assert.equal(isSupabaseConfigured({}), false);
  assert.equal(
    isSupabaseConfigured({ NEXT_PUBLIC_SUPABASE_URL: "https://x" }),
    false,
  );
  assert.equal(
    isSupabaseConfigured({
      NEXT_PUBLIC_SUPABASE_URL: "https://x",
      NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "k",
    }),
    true,
  );
  assert.deepEqual(
    getSupabaseConfig({
      NEXT_PUBLIC_SUPABASE_URL: " https://x ",
      NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: " k ",
    }),
    { url: "https://x", publishableKey: "k" },
  );
});

test("site origin falls back to localhost only outside production", () => {
  assert.equal(getSiteOrigin({}), "http://localhost:3210");
  assert.equal(
    getSiteOrigin({ NODE_ENV: "development" }),
    "http://localhost:3210",
  );
  assert.equal(getSiteOrigin({ NODE_ENV: "production" }), null);
  assert.equal(
    getSiteOrigin({
      NODE_ENV: "production",
      NEXT_PUBLIC_SITE_URL: " https://hive.example/ ",
    }),
    "https://hive.example",
  );
  assert.equal(getSiteOrigin({ NEXT_PUBLIC_SITE_URL: "not a url" }), null);
});

test("supabase origin is derived from the configured URL", () => {
  assert.equal(getSupabaseOrigin({}), null);
  assert.equal(
    getSupabaseOrigin({
      NEXT_PUBLIC_SUPABASE_URL: "https://proj.supabase.co",
      NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "k",
    }),
    "https://proj.supabase.co",
  );
});

test("isUuid validates device ids", () => {
  assert.equal(isUuid("123e4567-e89b-12d3-a456-426614174000"), true);
  assert.equal(isUuid("not-a-uuid"), false);
  assert.equal(isUuid(""), false);
});

test("password needs at least 12 characters", () => {
  assert.ok(validatePassword("short"));
  assert.equal(validatePassword("a".repeat(12)), null);
});

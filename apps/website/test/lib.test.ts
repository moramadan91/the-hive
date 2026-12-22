import test from "node:test";
import assert from "node:assert/strict";
import { safeRedirectPath } from "../src/lib/redirect.ts";
import { loopbackTarget } from "../src/lib/loopback.ts";
import {
  getSiteOrigin,
  getSupabaseConfig,
  getSupabaseOrigin,
  isSupabaseConfigured,
  isUuid,
  validatePassword,
  validatePasswordConfirmation,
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

test("password requires 8 characters, an ASCII letter, and a digit", () => {
  assert.ok(validatePassword("a1bcdef"));
  assert.ok(validatePassword("abcdefgh"));
  assert.ok(validatePassword("12345678"));
  assert.equal(validatePassword("abcd1234"), null);
});
test("password confirmation must match", () => {
  assert.equal(validatePasswordConfirmation("abcd1234", "abcd1234"), null);
  assert.equal(
    validatePasswordConfirmation("abcd1234", "abcd1235"),
    "The passwords do not match.",
  );
});

test("a desktop sign-in code only goes back to this computer", () => {
  const go = (q: string) => loopbackTarget(new URLSearchParams(q));
  const state = "s".repeat(43);
  assert.equal(
    go(`port=50123&state=${state}&code=abc`),
    `http://127.0.0.1:50123/callback?state=${state}&code=abc`,
  );
  assert.match(
    go(`port=50123&state=${state}&error=x`)!,
    /error=sign_in_failed/,
  );
  for (const port of ["80", "70000", "1e4", "50123@evil.com", ""])
    assert.equal(
      go(`port=${encodeURIComponent(port)}&state=${state}&code=a`),
      null,
    );
  assert.equal(go("port=50123&state=short&code=a"), null);
});

import {
  authErrorMessage,
  browserLabel,
  buildCsp,
  problemMessage,
  validateDisplayName,
} from "../src/lib/account.ts";
test("browser labels are short and safe", () => {
  assert.equal(
    browserLabel(
      "Mozilla/5.0 (Macintosh; Intel Mac OS X) AppleWebKit/537.36 Chrome/120.0 Safari/537.36",
    ),
    "Chrome on macOS",
  );
  assert.equal(browserLabel("node"), "Browser");
});
test("problem keys map only to fixed messages", () => {
  assert.match(problemMessage("link")!, /expired or was already used/);
  assert.equal(problemMessage("https://bad"), null);
  assert.match(problemMessage("link", true)!, /Ask for a new one/);
});
test("display name validation trims and permits empty", () => {
  assert.equal(validateDisplayName("  "), null);
  assert.equal(validateDisplayName("  Alice  "), null);
  assert.ok(validateDisplayName("x".repeat(81)));
});
test("CSP uses a nonce and omits inline scripts", () => {
  const csp = buildCsp("abc", false);
  assert.match(csp, /nonce-abc/);
  assert.doesNotMatch(csp, /script-src[^;]*unsafe-inline/);
});
test("auth errors use fixed send failure messages", () => {
  assert.equal(
    authErrorMessage("over_email_send_rate_limit", "x"),
    "Too many emails were sent. Try again in an hour",
  );
  assert.equal(
    authErrorMessage("weak_password", "x"),
    "Use at least 8 characters, with a letter and a number.",
  );
});

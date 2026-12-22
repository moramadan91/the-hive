"use server";
import { redirect } from "next/navigation";
import { createSupabaseServerClient } from "../lib/supabase-server.ts";
import { safeRedirectPath } from "../lib/redirect.ts";
import { getSiteOrigin, isUuid, validatePassword } from "../lib/config.ts";

const GENERIC = "Something went wrong. Check your details and try again.";
const NOT_OPEN = "Accounts are not open yet.";

export type AuthState = {
  error?: string;
  notice?: string;
  next?: string | undefined;
};

async function client() {
  return createSupabaseServerClient();
}

export async function login(_: AuthState, form: FormData): Promise<AuthState> {
  const supabase = await client();
  if (!supabase) return { error: NOT_OPEN };
  const email = String(form.get("email") ?? "");
  const password = String(form.get("password") ?? "");
  const { error } = await supabase.auth.signInWithPassword({ email, password });
  if (error)
    return {
      error:
        error.code === "invalid_credentials"
          ? "Email or password is not right."
          : GENERIC,
    };
  // The form plays the joining scene, then opens this page.
  return { next: safeRedirectPath(String(form.get("next") ?? "/account")) };
}

export async function signup(_: AuthState, form: FormData): Promise<AuthState> {
  const supabase = await client();
  if (!supabase) return { error: NOT_OPEN };
  const origin = getSiteOrigin();
  if (!origin) return { error: NOT_OPEN };
  const password = String(form.get("password") ?? "");
  const invalid = validatePassword(password);
  if (invalid) return { error: invalid };
  const email = String(form.get("email") ?? "");
  const { error } = await supabase.auth.signUp({
    email,
    password,
    options: { emailRedirectTo: `${origin}/auth/callback` },
  });
  if (error) return { error: GENERIC };
  return { notice: "Check your email to confirm your account, then sign in." };
}

export async function reset(_: AuthState, form: FormData): Promise<AuthState> {
  const supabase = await client();
  if (!supabase) return { error: NOT_OPEN };
  const origin = getSiteOrigin();
  if (!origin) return { error: NOT_OPEN };
  const email = String(form.get("email") ?? "");
  await supabase.auth.resetPasswordForEmail(email, {
    redirectTo: `${origin}/auth/callback?next=/reset/new`,
  });
  return {
    notice: "If an account matches that email, a reset link is on its way.",
  };
}

export async function updatePassword(
  _: AuthState,
  form: FormData,
): Promise<AuthState> {
  const supabase = await client();
  if (!supabase) return { error: NOT_OPEN };
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const password = String(form.get("password") ?? "");
  const invalid = validatePassword(password);
  if (invalid) return { error: invalid };
  const { error } = await supabase.auth.updateUser({ password });
  if (error) return { error: GENERIC };
  await supabase.auth.signOut({ scope: "others" });
  redirect("/account");
}

export async function google(_: AuthState, form: FormData): Promise<AuthState> {
  const supabase = await client();
  if (!supabase) return { error: NOT_OPEN };
  const origin = getSiteOrigin();
  if (!origin) return { error: NOT_OPEN };
  const next = safeRedirectPath(String(form.get("next") ?? "/account"));
  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: "google",
    options: {
      redirectTo: `${origin}/auth/callback?next=${encodeURIComponent(next)}`,
    },
  });
  if (error || !data.url) return { error: GENERIC };
  redirect(data.url);
}

export async function signOut(): Promise<void> {
  const supabase = await client();
  if (supabase) await supabase.auth.signOut();
  redirect("/login");
}

export async function revokeDevice(form: FormData): Promise<void> {
  const supabase = await client();
  if (!supabase) redirect("/login");
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const deviceId = String(form.get("device_id") ?? "");
  if (!isUuid(deviceId)) redirect("/account?revoke=error");
  const { error } = await supabase.rpc("revoke_device", {
    device_id: deviceId,
  });
  if (error) redirect("/account?revoke=error");
  redirect("/account");
}

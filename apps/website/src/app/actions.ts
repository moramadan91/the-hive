"use server";
import { createClient } from "@supabase/supabase-js";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createSupabaseServerClient } from "../lib/supabase-server.ts";
import { safeRedirectPath } from "../lib/redirect.ts";
import {
  getSiteOrigin,
  getSupabaseConfig,
  isUuid,
  validatePassword,
  validatePasswordConfirmation,
} from "../lib/config.ts";
import { authErrorMessage, validateDisplayName } from "../lib/account.ts";

const GENERIC = "Something went wrong. Check your details and try again.";
const NOT_OPEN = "Accounts are not open yet.";
export type AuthState = {
  error?: string;
  notice?: string;
  next?: string | undefined;
  email?: string;
};
type SectionState = { error?: string; notice?: string };
async function client() {
  return createSupabaseServerClient();
}
async function current() {
  const supabase = await client();
  if (!supabase) return { supabase: null, user: null };
  const {
    data: { user },
  } = await supabase.auth.getUser();
  return { supabase, user };
}

export async function login(_: AuthState, form: FormData): Promise<AuthState> {
  const supabase = await client();
  if (!supabase) return { error: NOT_OPEN };
  const email = String(form.get("email") ?? "");
  const { error } = await supabase.auth.signInWithPassword({
    email,
    password: String(form.get("password") ?? ""),
  });
  if (error)
    return {
      error:
        error.code === "invalid_credentials"
          ? "Email or password is not right."
          : error.code === "email_not_confirmed"
            ? "Confirm your email first"
            : GENERIC,
      ...(error.code === "email_not_confirmed" ? { email } : {}),
    };
  return { next: safeRedirectPath(String(form.get("next") ?? "/account")) };
}
export async function resend(_: AuthState, form: FormData): Promise<AuthState> {
  const supabase = await client();
  const origin = getSiteOrigin();
  const email = String(form.get("email") ?? "");
  if (!supabase || !origin) return { error: NOT_OPEN };
  const { error } = await supabase.auth.resend({
    type: "signup",
    email,
    options: { emailRedirectTo: `${origin}/auth/callback` },
  });
  return error
    ? { error: authErrorMessage(error.code, GENERIC), email }
    : {
        notice: `If ${email} still needs confirming, a new link is on its way. Look in Spam too.`,
        email,
      };
}
export async function signup(_: AuthState, form: FormData): Promise<AuthState> {
  const supabase = await client();
  if (!supabase) return { error: NOT_OPEN };
  const origin = getSiteOrigin();
  if (!origin) return { error: NOT_OPEN };
  const password = String(form.get("password") ?? "");
  const mismatch = validatePasswordConfirmation(
    password,
    String(form.get("confirm_password") ?? ""),
  );
  if (mismatch) return { error: mismatch };
  const invalid = validatePassword(password);
  if (invalid) return { error: invalid };
  const email = String(form.get("email") ?? "");
  const { error } = await supabase.auth.signUp({
    email,
    password,
    options: { emailRedirectTo: `${origin}/auth/callback` },
  });
  if (error) return { error: authErrorMessage(error.code, GENERIC) };
  // The same words for a new and a known address, so nobody can test who has an account.
  return {
    notice: `If ${email} is new here, a confirmation link is on its way. Look in Spam too. If you already have an account, also through Google, no link is sent: sign in or reset your password.`,
    email,
  };
}
export async function reset(_: AuthState, form: FormData): Promise<AuthState> {
  const supabase = await client();
  const origin = getSiteOrigin();
  if (!supabase || !origin) return { error: NOT_OPEN };
  await supabase.auth.resetPasswordForEmail(String(form.get("email") ?? ""), {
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
  const jar = await cookies();
  if (!jar.get("hive-recovery")) redirect("/account");
  const { supabase, user } = await current();
  if (!supabase || !user) redirect("/account");
  const password = String(form.get("password") ?? "");
  const mismatch = validatePasswordConfirmation(
    password,
    String(form.get("confirm_password") ?? ""),
  );
  if (mismatch) return { error: mismatch };
  const invalid = validatePassword(password);
  if (invalid) return { error: invalid };
  const { error } = await supabase.auth.updateUser({ password });
  if (error) return { error: authErrorMessage(error.code, GENERIC) };
  jar.delete({ name: "hive-recovery", path: "/reset" });
  const { error: revokeError } = await supabase.rpc("revoke_other_sessions");
  if (revokeError) await supabase.auth.signOut({ scope: "others" });
  revalidatePath("/account");
  redirect("/account?changed=password");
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
  if (supabase) await supabase.auth.signOut({ scope: "local" });
  redirect("/login");
}
export async function saveProfile(
  _: SectionState,
  form: FormData,
): Promise<SectionState> {
  const { supabase, user } = await current();
  if (!supabase || !user) redirect("/login");
  const display_name = String(form.get("display_name") ?? "").trim();
  const invalid = validateDisplayName(display_name);
  if (invalid) return { error: invalid };
  const { data, error } = await supabase
    .from("profiles")
    .update({ display_name: display_name || null })
    .eq("user_id", user.id)
    .select("user_id")
    .maybeSingle();
  if (error || !data)
    return { error: "Could not save your profile. Try again." };
  revalidatePath("/account");
  return { notice: "Profile saved" };
}
export async function changePassword(
  _: SectionState,
  form: FormData,
): Promise<SectionState> {
  const { supabase, user } = await current();
  if (!supabase || !user) redirect("/login");
  const email = user.email;
  if (!email) return { error: GENERIC };
  const identity = user.identities?.some((i) => i.provider === "email");
  if (!identity) return { error: GENERIC };
  const currentPassword = String(form.get("current_password") ?? "");
  const password = String(form.get("password") ?? "");
  const mismatch = validatePasswordConfirmation(
    password,
    String(form.get("confirm_password") ?? ""),
  );
  if (mismatch) return { error: mismatch };
  const invalid = validatePassword(password);
  if (invalid) return { error: invalid };
  const config = getSupabaseConfig();
  if (!config) return { error: NOT_OPEN };
  const requestHeaders = await headers();
  const ua = requestHeaders.get("user-agent")?.trim().slice(0, 300);
  const check = createClient(config.url, config.publishableKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
    ...(ua ? { global: { headers: { "User-Agent": ua } } } : {}),
  });
  const verified = await check.auth.signInWithPassword({
    email,
    password: currentPassword,
  });
  if (verified.error || verified.data.user?.id !== user.id) {
    await check.auth.signOut({ scope: "local" });
    return {
      error:
        verified.error && verified.error.code !== "invalid_credentials"
          ? "Could not check your current password. Try again later."
          : "Current password is not right.",
    };
  }
  const { error } = await supabase.auth.updateUser({
    password,
    current_password: currentPassword,
  });
  await check.auth.signOut({ scope: "local" });
  if (error) return { error: authErrorMessage(error.code, GENERIC) };
  const { error: revokeError } = await supabase.rpc("revoke_other_sessions");
  revalidatePath("/account");
  return revokeError
    ? {
        error:
          "Your password changed, but your other sessions are still signed in.",
      }
    : { notice: "Password changed" };
}
export async function revokeSession(
  _: SectionState,
  form: FormData,
): Promise<SectionState> {
  const { supabase, user } = await current();
  if (!supabase || !user) redirect("/login");
  const id = String(form.get("session_id") ?? "");
  if (!isUuid(id)) return { error: "Could not end that session." };
  const { error } = await supabase.rpc("revoke_session", { session_id: id });
  if (error) return { error: "Could not end that session. Try again." };
  revalidatePath("/account");
  return { notice: "Session signed out" };
}
export async function revokeOthers(
  _: SectionState,
  _form: FormData,
): Promise<SectionState> {
  const { supabase, user } = await current();
  if (!supabase || !user) redirect("/login");
  const { error } = await supabase.rpc("revoke_other_sessions");
  if (error) return { error: "Could not sign out other sessions. Try again." };
  revalidatePath("/account");
  return { notice: "Other sessions signed out" };
}
export async function sendPasswordLink(
  _: SectionState,
  _form: FormData,
): Promise<SectionState> {
  const { supabase, user } = await current();
  const origin = getSiteOrigin();
  if (!supabase || !user?.email || !origin) redirect("/login");
  const { error } = await supabase.auth.resetPasswordForEmail(user.email, {
    redirectTo: `${origin}/auth/callback?next=/reset/new`,
  });
  return error
    ? { error: "We could not send the email right now. Try again later." }
    : { notice: "Check your email for a link to set a password." };
}

export type SupabaseConfig = { url: string; publishableKey: string };

export function getSupabaseConfig(
  env: Record<string, string | undefined> = process.env,
): SupabaseConfig | null {
  const url = env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const publishableKey = env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY?.trim();
  if (!url || !publishableKey) return null;
  return { url, publishableKey };
}

export function isSupabaseConfigured(
  env: Record<string, string | undefined> = process.env,
): boolean {
  return getSupabaseConfig(env) !== null;
}

export function getSiteOrigin(
  env: Record<string, string | undefined> = process.env,
): string | null {
  const raw = env.NEXT_PUBLIC_SITE_URL?.trim();
  if (!raw) {
    return env.NODE_ENV === "production" ? null : "http://localhost:3210";
  }
  try {
    return new URL(raw).origin;
  } catch {
    return null;
  }
}

export function getSupabaseOrigin(
  env: Record<string, string | undefined> = process.env,
): string | null {
  const config = getSupabaseConfig(env);
  if (!config) return null;
  try {
    return new URL(config.url).origin;
  } catch {
    return null;
  }
}

export function isUuid(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
    value,
  );
}

export const MIN_PASSWORD_LENGTH = 8;
export const PASSWORD_RULE_MESSAGE =
  "Use at least 8 characters, with a letter and a number.";
export const PASSWORD_MISMATCH_MESSAGE = "The passwords do not match.";

export function validatePassword(password: string): string | null {
  return password.length >= MIN_PASSWORD_LENGTH &&
    /[A-Za-z]/.test(password) &&
    /[0-9]/.test(password)
    ? null
    : PASSWORD_RULE_MESSAGE;
}

export function validatePasswordConfirmation(
  password: string,
  confirmation: string,
): string | null {
  return password === confirmation ? null : PASSWORD_MISMATCH_MESSAGE;
}

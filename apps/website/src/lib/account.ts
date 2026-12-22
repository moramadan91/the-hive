import { PASSWORD_RULE_MESSAGE } from "./config.ts";
export function validateDisplayName(value: string): string | null {
  const name = value.trim();
  return name.length > 80
    ? "Display name must be 80 characters or fewer."
    : null;
}

export function browserLabel(agent: string | null | undefined): string {
  const ua = (agent ?? "").toLowerCase();
  const browser = ua.includes("edg/")
    ? "Edge"
    : ua.includes("firefox/")
      ? "Firefox"
      : ua.includes("opr/")
        ? "Opera"
        : ua.includes("chrome/")
          ? "Chrome"
          : ua.includes("safari/")
            ? "Safari"
            : null;
  const platform =
    ua.includes("iphone") || ua.includes("ipad")
      ? "iOS"
      : ua.includes("android")
        ? "Android"
        : ua.includes("mac os") || ua.includes("macintosh")
          ? "macOS"
          : ua.includes("windows")
            ? "Windows"
            : ua.includes("linux")
              ? "Linux"
              : null;
  return browser ? `${browser}${platform ? ` on ${platform}` : ""}` : "Browser";
}

export type Problem = "link" | "google";
export function problemMessage(
  value: string | null | undefined,
  reset = false,
): string | null {
  if (value === "link")
    return reset
      ? "That link has expired or was already used. Ask for a new one"
      : "That link has expired or was already used. If you just confirmed your email, sign in below";
  if (!reset && value === "google")
    return "Google sign-in did not finish. Try again";
  return null;
}

export function authErrorMessage(
  code: string | undefined,
  fallback: string,
): string {
  if (code === "weak_password") return PASSWORD_RULE_MESSAGE;
  if (code === "same_password")
    return "Choose a password that is different from your current one.";
  if (code === "over_email_send_rate_limit")
    return "Too many emails were sent. Try again in an hour";
  if (code === "email_address_not_authorized" || code === "unexpected_failure")
    return "We could not send the email right now. Use Google or try again later";
  if (code === "signup_disabled") return "Accounts are not open yet.";
  return fallback;
}

/** Account pages pass a nonce. Static pages cannot, so they allow inline scripts. */
export function buildCsp(nonce: string | null, development = false): string {
  return [
    "default-src 'self'",
    `script-src 'self' ${nonce ? `'nonce-${nonce}'` : "'unsafe-inline'"}${development ? " 'unsafe-eval'" : ""}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self'",
    "font-src 'self'",
    "connect-src 'self'",
    "frame-ancestors 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    ...(development ? [] : ["upgrade-insecure-requests"]),
  ].join("; ");
}

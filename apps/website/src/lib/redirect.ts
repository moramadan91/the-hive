/** Returns `next` only when it is a safe same-origin relative path. */
export function safeRedirectPath(
  next: string | null | undefined,
  fallback = "/account",
): string {
  if (!next) return fallback;
  if (!next.startsWith("/") || next.startsWith("//")) return fallback;
  if (next.includes("\\")) return fallback;
  try {
    const url = new URL(next, "https://the-hive.local");
    if (url.origin !== "https://the-hive.local") return fallback;
    return `${url.pathname}${url.search}${url.hash}`;
  } catch {
    return fallback;
  }
}

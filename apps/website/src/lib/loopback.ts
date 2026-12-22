/**
 * The desktop app signs in through the browser and listens on this computer.
 * Returns the only address a sign-in code may be passed on to, or null. The
 * code is useless without the verifier that never leaves the app.
 */
export function loopbackTarget(params: URLSearchParams): string | null {
  const port = params.get("port") ?? "";
  const state = params.get("state") ?? "";
  if (!/^[1-9]\d{3,4}$/.test(port)) return null;
  if (Number(port) < 1024 || Number(port) > 65535) return null;
  if (!/^[A-Za-z0-9_-]{16,128}$/.test(state)) return null;
  const target = new URL(`http://127.0.0.1:${port}/callback`);
  target.searchParams.set("state", state);
  const code = params.get("code");
  if (code && code.length <= 512) target.searchParams.set("code", code);
  else target.searchParams.set("error", "sign_in_failed");
  return target.href;
}

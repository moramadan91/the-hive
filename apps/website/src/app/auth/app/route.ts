import { NextResponse, type NextRequest } from "next/server";
import { getSiteOrigin } from "../../../lib/config.ts";
import { loopbackTarget } from "../../../lib/loopback.ts";

export function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const origin = getSiteOrigin() ?? "http://localhost:3210";
  const done = params.get("done") === "1" ? "" : "?failed=1";
  const target = params.has("done") ? null : loopbackTarget(params);
  const response = NextResponse.redirect(
    target ?? `${origin}/signed-in${done}`,
  );
  response.headers.set("Cache-Control", "no-store");
  response.headers.set("Referrer-Policy", "no-referrer");
  return response;
}

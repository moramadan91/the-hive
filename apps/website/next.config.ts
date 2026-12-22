import type { NextConfig } from "next";
import { downloads } from "./src/lib/release.ts";

function supabaseOrigin(): string | null {
  const raw = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  if (!raw) return null;
  try {
    return new URL(raw).origin;
  } catch {
    return null;
  }
}

const supabase = supabaseOrigin();
const directives = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self'",
  "font-src 'self'",
  supabase ? `connect-src 'self' ${supabase}` : "connect-src 'self'",
  "frame-ancestors 'none'",
  "base-uri 'self'",
  "form-action 'self'",
];
if (process.env.NODE_ENV === "production") {
  directives.push("upgrade-insecure-requests");
}
const csp = directives.join("; ");

const nextConfig: NextConfig = {
  transpilePackages: ["@the-hive/ui"],
  // Temporary, so the next version is not cached away by browsers.
  async redirects() {
    return Object.entries(downloads).map(([system, file]) => ({
      source: `/download/${system}`,
      destination: file.href,
      permanent: false,
    }));
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "Content-Security-Policy", value: csp },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          {
            key: "Permissions-Policy",
            value: "camera=(), microphone=(), geolocation=()",
          },
        ],
      },
      {
        // The home page shows this window in a frame.
        source: "/app/:path*",
        headers: [
          {
            key: "Content-Security-Policy",
            value: csp.replace(
              "frame-ancestors 'none'",
              "frame-ancestors 'self'",
            ),
          },
          { key: "X-Frame-Options", value: "SAMEORIGIN" },
        ],
      },
    ];
  },
};

export default nextConfig;

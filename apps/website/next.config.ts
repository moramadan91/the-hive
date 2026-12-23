import type { NextConfig } from "next";
import { buildCsp } from "./src/lib/account.ts";
import { downloads } from "./src/lib/release.ts";

const csp = buildCsp(null, process.env.NODE_ENV !== "production");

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
        // proxy.ts sends a stricter policy with a nonce on the account pages.
        source:
          "/:path((?!(?:login|signup|reset|reset/new|account|signed-in)$).*)",
        headers: [{ key: "Content-Security-Policy", value: csp }],
      },
      {
        // The home page shows this window in a frame. It draws its pictures itself.
        source: "/app/:path*",
        headers: [
          {
            key: "Content-Security-Policy",
            value: csp
              .replace("frame-ancestors 'none'", "frame-ancestors 'self'")
              .replace("img-src 'self'", "img-src 'self' blob:"),
          },
          { key: "X-Frame-Options", value: "SAMEORIGIN" },
        ],
      },
    ];
  },
};

export default nextConfig;

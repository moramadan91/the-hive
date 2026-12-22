import type { Metadata } from "next";
import type { ReactNode } from "react";
import "@fontsource-variable/inter";
import "./globals.css";

export const metadata: Metadata = {
  title: "The Hive",
  description:
    "Free, open source desktop app for working with several AI coding agents on your own computer.",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>
        <a className="skip" href="#main">
          Skip to content
        </a>
        <header className="site-header">
          <div className="wrap">
            <a className="brand" href="/">
              <svg
                aria-hidden="true"
                width="15"
                height="22"
                viewBox="0 0 296.6 446.1"
                xmlns="http://www.w3.org/2000/svg"
              >
                <path
                  fill="#75BCE8"
                  d="M0 0L65.8 0L65.8 76.67C65.8 111.98 71.43 144.96 88.02 169.95C102.86 192.31 120.91 204.98 138.77 204.98L148.3 204.98C180.35 204.98 204.98 229.62 204.98 261.67C204.98 293.71 180.35 318.35 148.3 318.35C116.25 318.35 91.62 293.71 91.62 261.67C91.62 255.26 93.69 248 93.69 241.2C93.69 209.39 62.81 182.88 33.16 182.88C27.31 182.88 17.62 181.92 0 191.3L0 0Z"
                />
                <path
                  fill="#7868C6"
                  d="M0 446.1L0 261.55C0 251.68 2.4 229.91 6.43 219.19C12.78 202.27 29.21 200.6 33.77 200.6C53.05 200.6 71.41 213.59 71.41 229.51C71.41 234.81 65.8 247.34 65.8 264.94L65.8 446.1L0 446.1Z"
                />
                <path
                  fill="#7868C6"
                  d="M230.9 446.1L230.9 264.54C230.9 201.76 181.6 179.36 149.94 179.36C135.21 179.36 134.89 180.81 124.89 182.25C108.48 176.79 98.48 158.81 98.48 144.97C98.48 130.69 108.71 122.27 120.68 119.58C130.61 117.35 139.28 116.02 152.93 116.02C228.85 116.02 296.55 173.85 296.55 262.46L296.55 446.1L230.9 446.1Z"
                />
              </svg>
              The Hive
            </a>
            <nav aria-label="Main">
              <a className="wide-only" href="/policy">
                Policy
              </a>
              <a href="/account">Account</a>
              <a className="primary" href="/download">
                Download
              </a>
            </nav>
          </div>
        </header>
        <main id="main">{children}</main>
        <footer className="site-footer">
          <nav aria-label="Footer">
            <a href="/policy">Policy</a>
            <a href="/privacy">Privacy</a>
            <a href="/terms">Terms</a>
            <a href="/support">Support</a>
            <a href="/login">Sign in</a>
          </nav>
          <p>Free and open source under the Apache License 2.0</p>
        </footer>
      </body>
    </html>
  );
}

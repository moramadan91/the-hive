import type { Metadata } from "next";
import type { ReactNode } from "react";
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
          <a className="brand" href="/">
            The Hive
          </a>
          <nav aria-label="Main">
            <a href="/download">Download</a>
            <a href="/policy">Policy</a>
            <a href="/account">Account</a>
          </nav>
        </header>
        <main id="main">{children}</main>
        <footer>
          <nav aria-label="Footer">
            <a href="/privacy">Privacy</a>
            <a href="/terms">Terms</a>
            <a href="/login">Sign in</a>
          </nav>
          <p>The Hive is free and open source under the Apache License 2.0.</p>
        </footer>
      </body>
    </html>
  );
}

const REPO = "https://github.com/moramadan91/the-hive";
export const VERSION = "0.0.6";
const files = `${REPO}/releases/download/v${VERSION}`;

export const downloads = {
  mac: {
    href: `${files}/The-Hive-${VERSION}-mac-apple-silicon.dmg`,
    size: "48 MB",
    sha256: "dfe6dfa8215cdd42ce915e41a44a06ba85a8e29bbe05631cca44b19e3dd736bf",
  },
  windows: {
    href: `${files}/The-Hive-${VERSION}-windows-x64-setup.exe`,
    size: "30 MB",
    sha256: "684d7acab283a034590395bab330e32e3a7d9c080d6b7ee7c5fa90461d5a57e4",
  },
};

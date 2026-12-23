const REPO = "https://github.com/moramadan91/the-hive";
export const VERSION = "0.0.12";
export const SUPPORT_EMAIL = "by.momo91@gmail.com";
const files = `${REPO}/releases/download/v${VERSION}`;

export const downloads = {
  mac: {
    href: `${files}/The-Hive-${VERSION}-mac-apple-silicon.dmg`,
    size: "51 MB",
    sha256: "8db1211a72dcebc1ea3e7600e222acfa1c78cf20532b28f76ef9f0ca40585012",
  },
  windows: {
    href: `${files}/The-Hive-${VERSION}-windows-x64-setup.exe`,
    size: "32 MB",
    sha256: "3dcf2a80c77330b7a438fa712baa2f8c58303d61b0b0abd43c55c9d1bc27eb72",
  },
};

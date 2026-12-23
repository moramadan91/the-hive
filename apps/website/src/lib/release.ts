const REPO = "https://github.com/moramadan91/the-hive";
export const VERSION = "0.0.16";
export const SUPPORT_EMAIL = "by.momo91@gmail.com";
const files = `${REPO}/releases/download/v${VERSION}`;

export const downloads = {
  mac: {
    href: `${files}/The-Hive-${VERSION}-mac-apple-silicon.dmg`,
    size: "51 MB",
    sha256: "33bbb8a3fa864a45e349598a157fa846a07c37efe94e3358e25e17de5f17a15c",
  },
  windows: {
    href: `${files}/The-Hive-${VERSION}-windows-x64-setup.exe`,
    size: "32 MB",
    sha256: "040b5122a752a0d628c22278ac171572c3414bdd2b3545a93438077e2716ae7a",
  },
};

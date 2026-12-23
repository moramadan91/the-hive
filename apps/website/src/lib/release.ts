const REPO = "https://github.com/moramadan91/the-hive";
export const VERSION = "0.0.9";
export const SUPPORT_EMAIL = "by.momo91@gmail.com";
const files = `${REPO}/releases/download/v${VERSION}`;

export const downloads = {
  mac: {
    href: `${files}/The-Hive-${VERSION}-mac-apple-silicon.dmg`,
    size: "51 MB",
    sha256: "77d6b9041da0582015558698d66fa32222f4b394fcee1d0430f4572089ee16f8",
  },
  windows: {
    href: `${files}/The-Hive-${VERSION}-windows-x64-setup.exe`,
    size: "32 MB",
    sha256: "4c7c6e156e7c31c52fc70ccebdffb59bdec5dd6b73eb1a0bb9e6479215dc20e7",
  },
};

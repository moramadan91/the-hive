const REPO = "https://github.com/moramadan91/the-hive";
export const VERSION = "0.0.18";
export const SUPPORT_EMAIL = "by.momo91@gmail.com";
const files = `${REPO}/releases/download/v${VERSION}`;

export const downloads = {
  mac: {
    href: `${files}/The-Hive-${VERSION}-mac-apple-silicon.dmg`,
    size: "51 MB",
    sha256: "d89f066204b770bb67fcb0a2e30e63b0a6f1f93325cd11f0bffdb5095bb8ae5a",
  },
  windows: {
    href: `${files}/The-Hive-${VERSION}-windows-x64-setup.exe`,
    size: "32 MB",
    sha256: "d78e12cb505533a51bef43b273208a99c21752993ae4ef87719b458122a18dec",
  },
};

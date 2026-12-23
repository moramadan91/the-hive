const REPO = "https://github.com/moramadan91/the-hive";
export const VERSION = "0.0.14";
export const SUPPORT_EMAIL = "by.momo91@gmail.com";
const files = `${REPO}/releases/download/v${VERSION}`;

export const downloads = {
  mac: {
    href: `${files}/The-Hive-${VERSION}-mac-apple-silicon.dmg`,
    size: "51 MB",
    sha256: "4a49bd964aaa9fe663bbfa9f8e206f3d23ebd9cf7a15dbd59b22aa6b5eb6a264",
  },
  windows: {
    href: `${files}/The-Hive-${VERSION}-windows-x64-setup.exe`,
    size: "32 MB",
    sha256: "a5d76375d243a086ffd3f5ce0dfb46ef8e274ac1f511a6933a589c3f71e6a4ce",
  },
};

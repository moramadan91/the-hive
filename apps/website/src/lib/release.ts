const REPO = "https://github.com/moramadan91/the-hive";
export const VERSION = "0.0.11";
export const SUPPORT_EMAIL = "by.momo91@gmail.com";
const files = `${REPO}/releases/download/v${VERSION}`;

export const downloads = {
  mac: {
    href: `${files}/The-Hive-${VERSION}-mac-apple-silicon.dmg`,
    size: "51 MB",
    sha256: "f576f65117463f0273ae18b52538b2dac11b8f4ceb7c6f3b0fd05c22b3cf9d19",
  },
  windows: {
    href: `${files}/The-Hive-${VERSION}-windows-x64-setup.exe`,
    size: "32 MB",
    sha256: "e39467b5b8e8af4c34ed8b5be8987a2c60d9002bb305c5f03ecaefb9a2910c28",
  },
};

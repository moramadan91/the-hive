const REPO = "https://github.com/moramadan91/the-hive";
export const VERSION = "0.0.4";
const files = `${REPO}/releases/download/v${VERSION}`;

export const downloads = {
  mac: {
    href: `${files}/The-Hive-${VERSION}-mac-apple-silicon.dmg`,
    size: "47 MB",
    sha256: "e3bf292982e41802e06b978e66ce6fbecd77c125328dca208d02d1fbb61a7430",
  },
  windows: {
    href: `${files}/The-Hive-${VERSION}-windows-x64-setup.exe`,
    size: "30 MB",
    sha256: "7e1b71bf06e09b2ff4e53765c8c5c3cc53bb7b397cc4896ca1111dce42868eba",
  },
};

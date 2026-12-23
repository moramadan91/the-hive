const REPO = "https://github.com/moramadan91/the-hive";
export const VERSION = "0.0.10";
export const SUPPORT_EMAIL = "by.momo91@gmail.com";
const files = `${REPO}/releases/download/v${VERSION}`;

export const downloads = {
  mac: {
    href: `${files}/The-Hive-${VERSION}-mac-apple-silicon.dmg`,
    size: "51 MB",
    sha256: "7167ef331e457d240552ea3dab993a81838608f4ce2b1c17cbf200a6bc733e9a",
  },
  windows: {
    href: `${files}/The-Hive-${VERSION}-windows-x64-setup.exe`,
    size: "32 MB",
    sha256: "20d3aa5fefd8b8c8b29b5f70ba4d21fd618bd4018fa39734b3b0a94408684f86",
  },
};

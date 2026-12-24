const REPO = "https://github.com/moramadan91/the-hive";
export const VERSION = "1.0.0";
export const SUPPORT_EMAIL = "by.momo91@gmail.com";
export const APP_STORE = "https://apps.apple.com/app/id6850905051";
const files = `${REPO}/releases/download/v${VERSION}`;

export const downloads = {
  mac: {
    href: `${files}/The-Hive-${VERSION}-mac-apple-silicon.dmg`,
    size: "51 MB",
    sha256: "8e23e43fee9dfb1dd4c223b3eb87455a624aeb3fbffe6cfe948cf0e19b27bb93",
  },
  windows: {
    href: `${files}/The-Hive-${VERSION}-windows-x64-setup.exe`,
    size: "32 MB",
    sha256: "dc523a0f0aafc0adfdba45064b34dc1d757c0660a91724e6b459e6349d3ac3a3",
  },
};

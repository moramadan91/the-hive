const REPO = "https://github.com/moramadan91/the-hive";
export const VERSION = "0.0.13";
export const SUPPORT_EMAIL = "by.momo91@gmail.com";
const files = `${REPO}/releases/download/v${VERSION}`;

export const downloads = {
  mac: {
    href: `${files}/The-Hive-${VERSION}-mac-apple-silicon.dmg`,
    size: "51 MB",
    sha256: "66a2be25ada4b24b3897ed3c4084de8d07e23d9a382d154ee0471ab715a6d58a",
  },
  windows: {
    href: `${files}/The-Hive-${VERSION}-windows-x64-setup.exe`,
    size: "32 MB",
    sha256: "2fb03e52cef9295cb422a99fe5e5b68274adea328f7b232d9a01eb45d0b7480e",
  },
};

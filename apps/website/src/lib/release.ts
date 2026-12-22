const REPO = "https://github.com/moramadan91/the-hive";
export const VERSION = "0.0.7";
export const SUPPORT_EMAIL = "by.momo91@gmail.com";
const files = `${REPO}/releases/download/v${VERSION}`;

export const downloads = {
  mac: {
    href: `${files}/The-Hive-${VERSION}-mac-apple-silicon.dmg`,
    size: "51 MB",
    sha256: "8b8e218b70381ad4f2ff4151e335431f3e293a22715ea40e6c61f7ca40320fb2",
  },
  windows: {
    href: `${files}/The-Hive-${VERSION}-windows-x64-setup.exe`,
    size: "32 MB",
    sha256: "b45ee15d3f84b056e21870634b476143f8c6a05a0864445bfc63f79ab91e17a9",
  },
};

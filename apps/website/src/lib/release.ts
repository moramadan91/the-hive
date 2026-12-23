const REPO = "https://github.com/moramadan91/the-hive";
export const VERSION = "0.0.8";
export const SUPPORT_EMAIL = "by.momo91@gmail.com";
const files = `${REPO}/releases/download/v${VERSION}`;

export const downloads = {
  mac: {
    href: `${files}/The-Hive-${VERSION}-mac-apple-silicon.dmg`,
    size: "51 MB",
    sha256: "fde8024910259ccbd9ed50678d21cd63f51ab5b9dee97881dfad90220cab0f37",
  },
  windows: {
    href: `${files}/The-Hive-${VERSION}-windows-x64-setup.exe`,
    size: "32 MB",
    sha256: "f40286a03f3ffcb854b5492076f7a270a6288503f129cf5fa5006259cdfec33a",
  },
};

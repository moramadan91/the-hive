const REPO = "https://github.com/moramadan91/the-hive";
export const VERSION = "0.0.17";
export const SUPPORT_EMAIL = "by.momo91@gmail.com";
const files = `${REPO}/releases/download/v${VERSION}`;

export const downloads = {
  mac: {
    href: `${files}/The-Hive-${VERSION}-mac-apple-silicon.dmg`,
    size: "51 MB",
    sha256: "562906097666c2667feb7d5260921423c6fbc8b6dace32b18a253d062588276b",
  },
  windows: {
    href: `${files}/The-Hive-${VERSION}-windows-x64-setup.exe`,
    size: "32 MB",
    sha256: "124b8660e896151bf387351215a48356d4c1e8a07a9d55de073b4d3239ff8272",
  },
};

const REPO = "https://github.com/moramadan91/the-hive";
export const VERSION = "0.0.2";
const files = `${REPO}/releases/download/v${VERSION}`;

export const downloads = {
  mac: {
    href: `${files}/The-Hive-${VERSION}-mac-apple-silicon.dmg`,
    size: "48 MB",
    sha256: "4f1618204b16ce9d18736e07c8d0f6907cce3ac951d5d3ec5ecf77b400af388b",
  },
  windows: {
    href: `${files}/The-Hive-${VERSION}-windows-x64-setup.exe`,
    size: "30 MB",
    sha256: "de80537404c959809d011b68bfb622843653d7af2920a474511955af5f19be11",
  },
};

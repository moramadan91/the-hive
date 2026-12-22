const REPO = "https://github.com/moramadan91/the-hive";
export const VERSION = "0.0.4";
// The Windows build of 0.0.4 is not out yet.
export const WINDOWS_VERSION = "0.0.3";
const files = (version: string) => `${REPO}/releases/download/v${version}`;

export const downloads = {
  mac: {
    href: `${files(VERSION)}/The-Hive-${VERSION}-mac-apple-silicon.dmg`,
    size: "47 MB",
    sha256: "aa1631424b2b38b9d7f69e265005329753f87f6cad274d8dd930c4fd66eaa961",
  },
  windows: {
    href: `${files(WINDOWS_VERSION)}/The-Hive-${WINDOWS_VERSION}-windows-x64-setup.exe`,
    size: "30 MB",
    sha256: "7e1b71bf06e09b2ff4e53765c8c5c3cc53bb7b397cc4896ca1111dce42868eba",
  },
};

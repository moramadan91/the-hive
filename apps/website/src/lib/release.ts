const REPO = "https://github.com/moramadan91/the-hive";
export const VERSION = "0.0.4";
const files = `${REPO}/releases/download/v${VERSION}`;

export const downloads = {
  mac: {
    href: `${files}/The-Hive-${VERSION}-mac-apple-silicon.dmg`,
    size: "47 MB",
    sha256: "aa1631424b2b38b9d7f69e265005329753f87f6cad274d8dd930c4fd66eaa961",
  },
  windows: {
    href: `${files}/The-Hive-${VERSION}-windows-x64-setup.exe`,
    size: "30 MB",
    sha256: "1c00c756a81e4aa79029cf442fd53533db4853a5068caaded43876136ca736ae",
  },
};

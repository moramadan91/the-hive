export const REPO = "https://github.com/moramadan91/the-hive";
export const VERSION = "0.0.1";
const files = `${REPO}/releases/download/v${VERSION}`;

export const downloads = {
  mac: {
    href: `${files}/The-Hive-${VERSION}-mac-apple-silicon.dmg`,
    size: "48 MB",
    sha256: "eb8b1f2c7061fa5206c5f16b3e6e5616f5e1603f0e67a4b1d1ebd80fdd2f919d",
  },
  windows: {
    href: `${files}/The-Hive-${VERSION}-windows-x64-setup.exe`,
    size: "30 MB",
    sha256: "8cad321f0ec5f9d7c6c2adfdbc16db22516d25421da7f7eafeca0b99478667cf",
  },
};

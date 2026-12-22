const REPO = "https://github.com/moramadan91/the-hive";
export const VERSION = "0.0.5";
const files = `${REPO}/releases/download/v${VERSION}`;

export const downloads = {
  mac: {
    href: `${files}/The-Hive-${VERSION}-mac-apple-silicon.dmg`,
    size: "47 MB",
    sha256: "43f0d51778a1b4a4deaa1872f41f7a5bd636389b12b882b235fe1a6263496e78",
  },
  windows: {
    href: `${files}/The-Hive-${VERSION}-windows-x64-setup.exe`,
    size: "30 MB",
    sha256: "065fc45ed637952465ecd324bebc0f119d78277d420facd7108b8f994c33d821",
  },
};

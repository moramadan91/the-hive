const REPO = "https://github.com/moramadan91/the-hive";
export const VERSION = "0.0.15";
export const SUPPORT_EMAIL = "by.momo91@gmail.com";
const files = `${REPO}/releases/download/v${VERSION}`;

export const downloads = {
  mac: {
    href: `${files}/The-Hive-${VERSION}-mac-apple-silicon.dmg`,
    size: "51 MB",
    sha256: "d320932619814b0808e3832a9af5ddccc02285dda1188ad20add49547bf13399",
  },
  windows: {
    href: `${files}/The-Hive-${VERSION}-windows-x64-setup.exe`,
    size: "32 MB",
    sha256: "86357ed3ca95216a5095a8fab22c555fc6f6a49b35ce777291931517674b6ab3",
  },
};

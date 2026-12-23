// Builds two test installers that trust a throwaway key and a server on
// 127.0.0.1. Usage: node update-windows-build.mjs <output dir>
import { spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";

if (!process.argv[2])
  throw new Error("usage: update-windows-build.mjs <output dir>");
const out = resolve(process.argv[2]);
const root = resolve(import.meta.dirname, "../../..");
const desktop = join(root, "apps/desktop");
const key = join(out, "updater.key");
const password = randomUUID();
mkdirSync(out, { recursive: true });

// npx is a .cmd file on Windows, which spawn cannot start without a shell.
function tauri(args, env = {}) {
  const cli = join(root, "node_modules/@tauri-apps/cli/tauri.js");
  const result = spawnSync(process.execPath, [cli, ...args], {
    cwd: desktop,
    stdio: "inherit",
    env: { ...process.env, ...env },
  });
  if (result.status !== 0) throw new Error(`tauri ${args[0]} failed`);
}

tauri(["signer", "generate", "--ci", "-w", key, "-p", password]);
const pubkey = readFileSync(`${key}.pub`, "utf8").trim();
// Lets the test press the app's buttons. WebView2 did not take this from its
// environment variable in CI. All windows share one browser, so all need it.
// The second argument is Tauri's own default, which this setting replaces.
const { app } = JSON.parse(
  readFileSync(join(desktop, "src-tauri/tauri.conf.json"), "utf8"),
);
const windows = app.windows.map((window) => ({
  ...window,
  additionalBrowserArgs:
    "--remote-debugging-port=9333 --disable-features=msWebOOUI,msPdfOOUI,msSmartScreenProtection",
}));
for (const version of ["0.90.0", "0.90.1"]) {
  const config = join(out, `tauri-${version}.json`);
  writeFileSync(
    config,
    JSON.stringify({
      version,
      app: { windows },
      plugins: {
        updater: {
          pubkey,
          endpoints: ["http://127.0.0.1:17893/latest.json"],
          dangerousInsecureTransportProtocol: true,
        },
      },
      bundle: { createUpdaterArtifacts: true },
    }),
  );
  tauri(["build", "--bundles", "nsis", "--config", config], {
    TAURI_SIGNING_PRIVATE_KEY: readFileSync(key, "utf8"),
    TAURI_SIGNING_PRIVATE_KEY_PASSWORD: password,
  });
  const installer = join(
    desktop,
    `src-tauri/target/release/bundle/nsis/The Hive_${version}_x64-setup.exe`,
  );
  copyFileSync(installer, join(out, `${version}.exe`));
  copyFileSync(`${installer}.sig`, join(out, `${version}.exe.sig`));
}

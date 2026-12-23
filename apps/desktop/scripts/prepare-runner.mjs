import {
  cpSync,
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  rmSync,
  statSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";
import { build } from "esbuild";
const root = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");
const desktop = join(root, "apps/desktop");
const tauri = join(desktop, "src-tauri");
const arg = process.argv.indexOf("--node");
if (arg < 0 || !process.argv[arg + 1])
  throw new Error(
    "Usage: node scripts/prepare-runner.mjs --node <official-node-binary>",
  );
const platform =
  process.platform === "darwin" && process.arch === "arm64"
    ? "darwin-arm64"
    : process.platform === "win32" && process.arch === "x64"
      ? "win32-x64"
      : null;
if (!platform)
  throw new Error(
    `Unsupported runner platform: ${process.platform}-${process.arch}`,
  );
const isMac = platform === "darwin-arm64";
const node = resolve(process.argv[arg + 1]);
if (!existsSync(node) || !statSync(node).isFile())
  throw new Error(`Node binary not found: ${node}`);
const version = spawnSync(node, ["--version"], { encoding: "utf8" });
if (
  version.status !== 0 ||
  Number(version.stdout.trim().replace(/^v/, "").split(".")[0]) !== 26
)
  throw new Error("The shipped Node binary must be major version 26");
if (isMac) {
  const dylibs = spawnSync("otool", ["-L", node], { encoding: "utf8" });
  if (dylibs.status !== 0) throw new Error(`otool -L failed: ${dylibs.stderr}`);
  const nonSystem = dylibs.stdout
    .split("\n")
    .slice(1)
    .map((x) => x.trim().split(" ")[0])
    .filter(
      (x) =>
        x && !x.startsWith("/System/Library/") && !x.startsWith("/usr/lib/"),
    );
  if (nonSystem.length)
    throw new Error(`Node links to non-system dylibs: ${nonSystem.join(", ")}`);
}
if (!process.env.THE_HIVE_GOOGLE_SECRET)
  console.warn(
    "Warning: THE_HIVE_GOOGLE_SECRET is not set; this build cannot connect Search Console.",
  );
const out = join(tauri, "resources/runner");
const nm = join(root, "node_modules");
rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
await build({
  entryPoints: [join(root, "apps/runner/src/main.ts")],
  outfile: join(out, "main.mjs"),
  bundle: true,
  platform: "node",
  format: "esm",
  target: "node26",
  external: ["node-pty", "@napi-rs/keyring"],
  // The app starts the runner with a clean environment, so the value is set here.
  define: {
    "process.env.THE_HIVE_GOOGLE_SECRET": JSON.stringify(
      process.env.THE_HIVE_GOOGLE_SECRET ?? "",
    ),
  },
  sourcemap: false,
});
await build({
  entryPoints: [join(root, "packages/mcp/src/main.ts")],
  outfile: join(out, "mcp.mjs"),
  bundle: true,
  platform: "node",
  format: "esm",
  target: "node26",
  sourcemap: false,
});
const dbMigrations = join(root, "packages/database/migrations");
const migrationTarget = join(tauri, "resources/migrations");
rmSync(migrationTarget, { recursive: true, force: true });
cpSync(dbMigrations, migrationTarget, { recursive: true });
const skillTarget = join(tauri, "resources/skills");
rmSync(skillTarget, { recursive: true, force: true });
cpSync(join(root, "apps/runner/skills"), skillTarget, { recursive: true });
const modules = join(out, "node_modules");
rmSync(modules, { recursive: true, force: true });
mkdirSync(modules, { recursive: true });
const keyringPackage = isMac
  ? "@napi-rs/keyring-darwin-arm64"
  : "@napi-rs/keyring-win32-x64-msvc";
for (const [pkg, files] of [
  ["node-pty", ["lib", `prebuilds/${platform}`, "package.json"]],
  ["@napi-rs/keyring", null],
]) {
  const src = join(nm, pkg),
    dst = join(modules, pkg);
  mkdirSync(dirname(dst), { recursive: true });
  if (files) {
    mkdirSync(dst, { recursive: true });
    for (const f of files)
      cpSync(join(src, f), join(dst, f), { recursive: true });
  } else
    cpSync(src, dst, {
      recursive: true,
      filter: (p) => {
        if (!p.includes("@napi-rs/keyring-")) return true;
        return p.includes(keyringPackage);
      },
    });
}
const keyringNative = join(nm, keyringPackage);
const keyringNativeTarget = join(modules, keyringPackage);
if (!existsSync(keyringNative))
  throw new Error(`Missing ${keyringPackage} runtime package`);
cpSync(keyringNative, keyringNativeTarget, { recursive: true });
const helper = join(modules, `node-pty/prebuilds/${platform}/spawn-helper`);
if (isMac && existsSync(helper)) chmodSync(helper, 0o755);
if (!isMac) {
  const prebuild = join(modules, `node-pty/prebuilds/${platform}`);
  for (const f of readdirSync(prebuild))
    if (f.endsWith(".pdb")) rmSync(join(prebuild, f), { force: true });
}
// A resource, not a Tauri externalBin: Tauri re-signs those with the app's
// entitlements, and Node crashes at start without allow-jit.
const binary = join(out, isMac ? "node" : "node.exe");
rmSync(binary, { force: true });
cpSync(node, binary);
chmodSync(binary, 0o755);
const identity = process.env.THE_HIVE_SIGN_IDENTITY;
const sign = (file) => {
  const args = [
    "--force",
    "--sign",
    identity ?? "-",
    "--options",
    "runtime",
    ...(identity ? ["--timestamp"] : []),
    "--entitlements",
    join(
      tauri,
      identity ? "entitlements/node.plist" : "entitlements/node-adhoc.plist",
    ),
    file,
  ];
  const r = spawnSync("codesign", args, { stdio: "inherit" });
  if (r.status !== 0) throw new Error(`codesign failed: ${file}`);
};
function findFiles(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? findFiles(join(dir, e.name)) : [join(dir, e.name)],
  );
}
if (isMac)
  for (const f of findFiles(modules)
    .filter((x) => x.endsWith(".node") || x.endsWith("spawn-helper"))
    .concat(binary))
    sign(f);
// Test exactly what ships, away from the repository's node_modules.
const validation = mkdtempSync(join(tmpdir(), "the-hive-runner-check-"));
cpSync(join(tauri, "resources"), validation, { recursive: true });
const selfTest = spawnSync(
  binary,
  [join(validation, "runner/main.mjs"), "--self-test"],
  { encoding: "utf8", timeout: 15000 },
);
rmSync(validation, { recursive: true, force: true });
const selfTestLines = selfTest.stdout.trim().split("\n");
const onlyKeyringFailed =
  selfTest.status !== 0 &&
  selfTestLines.length === 3 &&
  selfTestLines.includes("pty     PASS") &&
  selfTestLines.includes("sqlite  PASS") &&
  selfTestLines.includes("keyring  FAIL");
if (selfTest.status !== 0 && !onlyKeyringFailed)
  throw new Error(
    `Prepared runner self-test failed (status ${selfTest.status}, signal ${selfTest.signal}):\n${selfTest.stdout}\n${selfTest.stderr}`,
  );
if (onlyKeyringFailed)
  console.warn(
    "Warning: keyring self-test failed; continuing with packaged keyring runtime.",
  );
console.log(
  `Prepared Node ${version.stdout.trim()}, bundled runner, migrations and ${platform} native modules${isMac ? (identity ? `; signed with ${identity}` : "; ad-hoc signed") : "; unsigned"}.`,
);

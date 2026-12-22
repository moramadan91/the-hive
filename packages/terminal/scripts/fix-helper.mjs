// node-pty ships its macOS helper without the right to run.
import { chmodSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";

if (process.platform === "darwin") {
  const helper = new URL(
    `./prebuilds/darwin-${process.arch}/spawn-helper`,
    import.meta.resolve("node-pty/package.json"),
  );
  if (existsSync(helper)) chmodSync(fileURLToPath(helper), 0o755);
}

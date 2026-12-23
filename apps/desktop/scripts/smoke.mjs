import { spawn, spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import {
  dataDir,
  exchange,
  prepareData,
  tokenPath,
  waitForToken,
} from "./smoke-common.mjs";

function fail(message) {
  throw new Error(`Desktop smoke test: ${message}`);
}
const executable = resolve(process.argv[2] ?? "");
if (!process.argv[2]) fail("usage: node smoke.mjs <path to app executable>");
if (process.platform !== "win32" && process.platform !== "darwin")
  fail(`unsupported platform ${process.platform}`);
if (existsSync(tokenPath) && !process.env.CI)
  fail(
    `refusing to use existing runner data at ${dataDir}; set CI only for an isolated test account`,
  );
const runnerDir =
  process.platform === "win32"
    ? join(dirname(executable), "resources/runner")
    : join(dirname(dirname(executable)), "Resources/resources/runner");
const node = join(
  runnerDir,
  process.platform === "win32" ? "node.exe" : "node",
);
const runner = join(runnerDir, "main.mjs");
for (const file of [executable, node, runner])
  if (!existsSync(file)) fail(`packaged file not found: ${file}`);
const selfTest = spawnSync(node, [runner, "--self-test"], {
  encoding: "utf8",
  timeout: 20000,
});
process.stdout.write(selfTest.stdout ?? "");
process.stderr.write(selfTest.stderr ?? "");
if (selfTest.status !== 0)
  fail(
    `packaged runner --self-test exited ${selfTest.status ?? selfTest.signal}`,
  );
prepareData();
const app = spawn(executable, [], { stdio: "ignore" });
const alive = () => app.exitCode === null && app.signalCode === null;
try {
  const token = await waitForToken(alive);
  const first = await exchange(token);
  if (first[0]?.result?.protocol !== 1 || !first[1]?.result?.pid)
    fail("hello/status response was invalid");
  const pid = first[1].result.pid;
  await delay(8000);
  if (!alive()) fail("desktop exited before the stability check");
  if ((await exchange(token))[1]?.result?.pid !== pid)
    fail("runner process changed during stability check");
  app.kill();
  const until = Date.now() + 10000;
  let gone = false;
  while (Date.now() < until) {
    try {
      process.kill(pid, 0);
    } catch {
      gone = true;
      break;
    }
    await delay(200);
  }
  if (!gone) fail("runner remained alive 10 seconds after desktop exit");
} catch (error) {
  if (alive()) app.kill();
  console.error(error.message);
  process.exitCode = 1;
}

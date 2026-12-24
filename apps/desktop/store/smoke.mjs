import { execFileSync, spawnSync } from "node:child_process";
import { setTimeout as delay } from "node:timers/promises";
import {
  exchange,
  prepareData,
  waitForToken,
} from "../scripts/smoke-common.mjs";

const [id, location] = process.argv.slice(2);
if (!process.env.CI || !id || !location)
  throw new Error(
    "usage, in CI only: node smoke.mjs <app id> <install folder>",
  );
/** Paths of the running copies of a program. */
const running = (name) =>
  execFileSync(
    "powershell",
    [
      "-NoProfile",
      "-Command",
      `Get-Process ${name} -ErrorAction SilentlyContinue | ForEach-Object Path`,
    ],
    { encoding: "utf8" },
  )
    .split(/\r?\n/)
    .filter((path) => path.toLowerCase().startsWith(location.toLowerCase()));

prepareData();
// explorer exits with 1 also when it starts the app.
spawnSync("explorer.exe", [`shell:AppsFolder\\${id}`]);
// The token is in the real AppData, so Windows did not hide the app's files.
const token = await waitForToken();
const pid = (await exchange(token))[1]?.result?.pid;
if (!pid) throw new Error("the runner gave no answer");
await delay(8000);
if ((await exchange(token))[1]?.result?.pid !== pid)
  throw new Error("the runner started again during the check");
if (!running("the-hive-desktop").length || !running("node").length)
  throw new Error("the app or its runner does not run from the package");
spawnSync("taskkill", ["/F", "/IM", "the-hive-desktop.exe"]);
console.log("store package: installed, started, runner answers");

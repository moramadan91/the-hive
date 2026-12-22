import { spawn } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { setTimeout as delay } from "node:timers/promises";
import { join } from "node:path";
import { connect } from "node:net";

const dataDir = join(process.env.LOCALAPPDATA, "The Hive Data");
const tokenPath = join(dataDir, "runner.token");
const app = spawn(
  "apps/desktop/src-tauri/target/release/the-hive-desktop.exe",
  [],
  { stdio: "ignore" },
);
function fail(message) {
  throw new Error(`Windows desktop smoke test: ${message}`);
}
async function waitForToken() {
  const until = Date.now() + 40000;
  while (Date.now() < until) {
    if (app.exitCode !== null) fail(`desktop exited early (${app.exitCode})`);
    if (existsSync(tokenPath)) return readFileSync(tokenPath, "utf8").trim();
    await delay(250);
  }
  fail("runner.token did not appear within 40 seconds");
}
function exchange(token, methods) {
  return new Promise((resolve, reject) => {
    const socket = connect(
      `\\\\.\\pipe\\the-hive-runner-${process.env.USERNAME}`,
    );
    let text = "";
    const replies = [];
    socket.setEncoding("utf8");
    socket.on("error", reject);
    socket.on("connect", () =>
      socket.write(
        `${JSON.stringify({ method: "hello", id: "h", token, hello: { surface: "desktop", app_version: "smoke", min_protocol: 1, max_protocol: 1 } })}\n${JSON.stringify({ method: methods, id: "s" })}\n`,
      ),
    );
    socket.on("data", (chunk) => {
      text += chunk;
      let i;
      while ((i = text.indexOf("\n")) >= 0) {
        replies.push(JSON.parse(text.slice(0, i)));
        text = text.slice(i + 1);
        if (replies.length === 2) {
          socket.end();
          resolve(replies);
        }
      }
    });
    socket.setTimeout(5000, () => {
      socket.destroy();
      reject(new Error("runner pipe timed out"));
    });
  });
}
try {
  const token = await waitForToken();
  const first = await exchange(token, "status");
  if (first[0]?.result?.protocol !== 1 || !first[1]?.result?.pid)
    fail("hello/status response was invalid");
  const pid = first[1].result.pid;
  await delay(8000);
  if (app.exitCode !== null) fail("desktop exited before the stability check");
  const second = await exchange(token, "status");
  if (second[1]?.result?.pid !== pid)
    fail("runner process changed or stopped during the stability check");
  app.kill();
  const until = Date.now() + 10000;
  while (Date.now() < until) {
    try {
      process.kill(pid, 0);
    } catch {
      break;
    }
    await delay(200);
  }
  try {
    process.kill(pid, 0);
    fail("runner remained alive 10 seconds after desktop exit");
  } catch (e) {
    if (e.message?.includes("remained alive")) throw e;
  }
} catch (error) {
  app.kill();
  console.error(error.message);
  process.exitCode = 1;
}

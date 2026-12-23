import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { connect } from "node:net";
import { join } from "node:path";
import { homedir } from "node:os";
import { setTimeout as delay } from "node:timers/promises";

export const dataDir =
  process.platform === "win32"
    ? join(
        process.env.LOCALAPPDATA ?? join(homedir(), "AppData/Local"),
        "The Hive Data",
      )
    : join(homedir(), "Library/Application Support/The Hive");
export const tokenPath = join(dataDir, "runner.token");

/** Before a start: no old token, and no update check except the test's own. */
export function prepareData() {
  mkdirSync(dataDir, { recursive: true });
  writeFileSync(join(dataDir, "app-settings.json"), '{"auto":false}');
  rmSync(tokenPath, { force: true });
}
/** Null while the file is missing or half written. */
export function readToken() {
  try {
    const token = readFileSync(tokenPath, "utf8").trim();
    return token.length === 64 ? token : null;
  } catch {
    return null;
  }
}
export async function waitForToken(alive = () => true, timeout = 40000) {
  const until = Date.now() + timeout;
  while (Date.now() < until) {
    if (!alive())
      throw new Error("desktop exited before runner.token appeared");
    const token = readToken();
    if (token) return token;
    await delay(250);
  }
  throw new Error("runner.token did not appear within the time limit");
}

export function exchange(token, method = "status") {
  return new Promise((resolve, reject) => {
    const socket =
      process.platform === "win32"
        ? connect(`\\\\.\\pipe\\the-hive-runner-${process.env.USERNAME}`)
        : connect(join(dataDir, "runner.sock"));
    let text = "";
    const replies = [];
    socket.setEncoding("utf8");
    socket.on("error", reject);
    socket.on("connect", () =>
      socket.write(
        `${JSON.stringify({ method: "hello", id: "h", token, hello: { surface: "desktop", app_version: "smoke", min_protocol: 1, max_protocol: 1 } })}\n${JSON.stringify({ method, id: "s" })}\n`,
      ),
    );
    socket.on("data", (chunk) => {
      text += chunk;
      let i;
      while ((i = text.indexOf("\n")) >= 0) {
        try {
          replies.push(JSON.parse(text.slice(0, i)));
        } catch (error) {
          socket.destroy();
          return reject(error);
        }
        text = text.slice(i + 1);
        if (replies.length === 2) {
          socket.end();
          resolve(replies);
        }
      }
    });
    socket.setTimeout(5000, () => {
      socket.destroy();
      reject(new Error("runner socket timed out"));
    });
  });
}

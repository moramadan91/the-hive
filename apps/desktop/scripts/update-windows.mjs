// The whole automatic update on Windows, with the installers of
// update-windows-build.mjs. Usage: node update-windows.mjs <that output dir>
import { spawn, spawnSync } from "node:child_process";
import { createServer } from "node:http";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { dataDir, exchange, prepareData, readToken } from "./smoke-common.mjs";

if (process.platform !== "win32" || !process.env.CI)
  throw new Error("This test installs and stops The Hive. It runs only in CI.");
if (!process.argv[2]) throw new Error("usage: update-windows.mjs <build dir>");
const dir = resolve(process.argv[2]);
const OLD = "0.90.0";
const NEW = "0.90.1";
const origin = "http://127.0.0.1:17893";
const exe = join(process.env.LOCALAPPDATA, "The Hive/the-hive-desktop.exe");
const marker = join(dataDir, "update-marker.txt");
const signature = readFileSync(join(dir, `${NEW}.exe.sig`), "utf8").trim();
const good = readFileSync(join(dir, `${NEW}.exe`));
const files = {
  "/good.exe": good,
  "/tampered.exe": Buffer.concat([good, Buffer.from([0])]),
};
let offer;
let asked = [];

function installedVersion() {
  const r = spawnSync(
    "powershell",
    [
      "-NoProfile",
      "-Command",
      "(Get-Item -LiteralPath $env:HIVE_EXE).VersionInfo.ProductVersion",
    ],
    { encoding: "utf8", env: { ...process.env, HIVE_EXE: exe } },
  );
  return r.stdout.trim();
}
const running = (pid) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
};
async function until(label, check, ms = 120_000) {
  const end = Date.now() + ms;
  let last;
  while (Date.now() < end) {
    try {
      last = await check();
      if (last?.ok) return last;
    } catch (error) {
      last = error.message;
    }
    await delay(500);
  }
  throw new Error(`${label}: gave up. Last seen: ${JSON.stringify(last)}`);
}
async function runnerPid() {
  const token = readToken();
  return token ? (await exchange(token))[1]?.result?.pid : null;
}
// The app's own buttons call these commands, so the test does the same through
// the debugging port that update-windows-build.mjs opens.
async function invoke(command) {
  const pages = await (await fetch("http://127.0.0.1:9333/json")).json();
  const page = pages.find(
    (x) => x.type === "page" && !x.url.includes("splash"),
  );
  if (!page) throw new Error("main window not found");
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  try {
    return await new Promise((done, reject) => {
      const timer = setTimeout(() => reject(new Error("no answer")), 5000);
      ws.onerror = () => reject(new Error("debugging port closed"));
      ws.onclose = ws.onerror;
      ws.onopen = () =>
        ws.send(
          JSON.stringify({
            id: 1,
            method: "Runtime.evaluate",
            params: {
              expression: `window.__TAURI_INTERNALS__.invoke(${JSON.stringify(command)})`,
              awaitPromise: true,
              returnByValue: true,
            },
          }),
        );
      ws.onmessage = (event) => {
        const message = JSON.parse(event.data);
        if (message.id !== 1) return;
        clearTimeout(timer);
        if (message.error || message.result.exceptionDetails)
          reject(new Error(event.data));
        else done(message.result.result.value);
      };
    });
  } finally {
    ws.close();
  }
}
/** Offers a file as a version, asks the app to check, returns where it ends. */
async function check(version, path) {
  offer = { version, path };
  asked = [];
  await until("update_check", async () => ({
    ok: true,
    value: await invoke("update_check"),
  }));
  const { status } = await until(`offer ${version} ${path}`, async () => {
    const status = await invoke("update_status");
    return { ok: ["ready", "error"].includes(status.state), status };
  });
  // Otherwise a dead server would look like a refused file.
  assert(asked.includes("/latest.json"), "the app never asked the server");
  console.log(`offered ${version} ${path}:`, JSON.stringify(status));
  return status;
}
function assert(ok, message) {
  if (!ok) throw new Error(message);
}

const server = createServer((req, res) => {
  asked.push(req.url);
  if (req.url === "/latest.json") {
    res.setHeader("content-type", "application/json");
    res.end(
      JSON.stringify({
        version: offer.version,
        notes: "Test",
        pub_date: new Date().toISOString(),
        platforms: {
          "windows-x86_64": { url: origin + offer.path, signature },
        },
      }),
    );
  } else if (files[req.url]) res.end(files[req.url]);
  else res.writeHead(404).end();
});

try {
  const install = spawnSync(join(dir, `${OLD}.exe`), ["/S"]);
  assert(install.status === 0, `installer ended with ${install.status}`);
  assert(existsSync(exe), `not installed at ${exe}`);
  assert(installedVersion().startsWith(OLD), `installed ${installedVersion()}`);
  prepareData();
  writeFileSync(marker, "kept");
  await new Promise((ok, bad) =>
    server.once("error", bad).listen(17893, "127.0.0.1", ok),
  );

  const app = spawn(exe, [], { stdio: "ignore" });
  const { pid } = await until("first start", async () => {
    const pid = await runnerPid();
    return { ok: Boolean(pid), pid };
  });

  const rejected = "Could not download the update";
  const tampered = await check(NEW, "/tampered.exe");
  assert(asked.includes("/tampered.exe"), "the changed file was not fetched");
  assert(tampered.error === rejected, "a changed file was not refused");
  const relabelled = await check("9.9.9", "/good.exe");
  assert(asked.includes("/good.exe"), "the relabelled file was not fetched");
  assert(relabelled.state === "error", "a wrong version was not refused");
  assert(installedVersion().startsWith(OLD), "a refused file was installed");

  const ready = await check(NEW, "/good.exe");
  assert(ready.state === "ready" && ready.version === NEW, "update not ready");
  // No answer is fine here: the app closes to let the installer work.
  await invoke("update_install").catch(() => {});
  await until("update", async () => {
    const version = installedVersion();
    const next = await runnerPid();
    return {
      ok: version.startsWith(NEW) && next && next !== pid,
      version,
      next,
    };
  });
  await until("old processes", () => ({
    ok: !running(app.pid) && !running(pid),
  }));
  assert(readFileSync(marker, "utf8") === "kept", "the data folder changed");
  console.log(`updated ${OLD} to ${NEW}, restarted by itself, data kept`);
} catch (error) {
  console.error(`Windows update test: ${error.message}`);
  process.exitCode = 1;
  const list = spawnSync(
    "powershell",
    [
      "-NoProfile",
      "-Command",
      "Get-CimInstance Win32_Process | Where-Object { $_.Name -match 'hive|webview2|setup' } | ForEach-Object { \"$($_.ProcessId) $($_.Name) $($_.CommandLine)\" }",
    ],
    { encoding: "utf8" },
  );
  console.error(list.stdout);
} finally {
  // The updated app was started by the installer, so it has no known pid.
  spawnSync("taskkill", ["/F", "/T", "/IM", "the-hive-desktop.exe"]);
  server.closeAllConnections();
  server.close();
}

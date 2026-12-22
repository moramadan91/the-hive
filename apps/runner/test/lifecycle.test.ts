import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn, type ChildProcess } from "node:child_process";
import { readFileSync, statSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import {
  ask,
  socketFor,
  rmTemp,
  entry,
  hello,
  rawConnect,
  start,
  stop,
  temp,
  waitClose,
  waitExit,
} from "./helpers.ts";

test("authenticates, manages projects, removes private files on shutdown", async () => {
  const dir = temp();
  const projBase = temp("the-hive-proj-");
  const socket = socketFor(dir);
  const project = join(projBase, "project");
  mkdirSync(project);
  let child: ChildProcess | undefined;
  try {
    child = await start(dir, socket);
    const token = readFileSync(join(dir, "runner.token"), "utf8");
    if (process.platform !== "win32") {
      assert.equal(statSync(dir).mode & 0o777, 0o700);
      assert.equal(statSync(join(dir, "runner.token")).mode & 0o777, 0o600);
    }
    const h = hello(token);
    const added = await ask(socket, [
      h,
      { method: "projects.add", id: "a", path: project },
    ]);
    assert.equal(added[1]?.id, "a");
    assert.ok((added[1] as { result?: unknown }).result);
    const listed = await ask(socket, [h, { method: "projects.list", id: "l" }]);
    assert.equal(listed[1]?.id, "l");
    assert.equal((listed[1] as { result: unknown[] }).result.length, 1);
    const shut = await ask(socket, [h, { method: "shutdown", id: "x" }]);
    assert.equal(shut[1]?.id, "x");
    await new Promise<void>((r) => child?.once("exit", () => r()));
    child = undefined;
    if (process.platform !== "win32")
      assert.equal(statSync(socket, { throwIfNoEntry: false }), undefined);
    assert.equal(
      statSync(join(dir, "runner.token"), { throwIfNoEntry: false }),
      undefined,
    );
  } finally {
    if (child) await stop(child);
    rmTemp(dir);
    rmTemp(projBase);
  }
});

test("shutdown destroys a silent open client within 3 seconds of SIGTERM", async () => {
  const dir = temp();
  const socket = socketFor(dir);
  let child: ChildProcess | undefined;
  let client;
  try {
    child = await start(dir, socket);
    client = await rawConnect(socket); // silent: never sends hello
    const t0 = Date.now();
    child.kill("SIGTERM");
    await new Promise<void>((r) => child?.once("exit", () => r()));
    const elapsed = Date.now() - t0;
    child = undefined;
    if (process.platform !== "win32")
      assert.ok(elapsed < 3000, `SIGTERM exit took ${elapsed}ms`);
    await waitClose(client);
  } finally {
    client?.destroy();
    if (child) await stop(child, "SIGKILL");
    rmTemp(dir);
  }
});

test("stale socket and token after kill -9 are replaced on restart, mode 0600", async () => {
  const dir = temp();
  const socket = socketFor(dir);
  let child: ChildProcess | undefined;
  let child2: ChildProcess | undefined;
  try {
    child = await start(dir, socket);
    const token1 = readFileSync(join(dir, "runner.token"), "utf8");
    await stop(child, "SIGKILL");
    child = undefined;
    if (process.platform !== "win32")
      assert.ok(statSync(socket, { throwIfNoEntry: false })); // left behind
    assert.ok(statSync(join(dir, "runner.token"), { throwIfNoEntry: false }));
    child2 = await start(dir, socket);
    const token2 = readFileSync(join(dir, "runner.token"), "utf8");
    assert.notEqual(token2, token1);
    if (process.platform !== "win32")
      assert.equal(statSync(join(dir, "runner.token")).mode & 0o777, 0o600);
    const res = await ask(socket, [hello(token2), { method: "ping", id: "p" }]);
    assert.deepEqual((res[1] as { result: unknown }).result, { pong: true });
  } finally {
    if (child) await stop(child, "SIGKILL");
    if (child2) await stop(child2);
    rmTemp(dir);
  }
});

test("hello timeout is injectable via --hello-timeout-ms", async () => {
  const dir = temp();
  const socket = socketFor(dir);
  let child: ChildProcess | undefined;
  let client;
  try {
    child = await start(dir, socket, ["--hello-timeout-ms", "100"]);
    client = await rawConnect(socket);
    const t0 = Date.now();
    await waitClose(client);
    assert.ok(Date.now() - t0 < 2000, "hello timeout did not fire promptly");
    client.destroy();
    client = undefined;
  } finally {
    client?.destroy();
    if (child) await stop(child);
    rmTemp(dir);
  }
});

test("concurrent starters leave exactly one ready runner and a usable token", async () => {
  const dir = temp();
  const socket = socketFor(dir);
  const children = Array.from({ length: 5 }, () =>
    spawn(process.execPath, [entry, "--data-dir", dir, "--socket", socket], {
      stdio: ["ignore", "pipe", "pipe"],
    }),
  );
  try {
    const readyChild = await new Promise<ChildProcess>((resolve, reject) => {
      let remaining = children.length;
      for (const child of children)
        child.once("exit", () => {
          remaining--;
          if (remaining === 0)
            reject(
              new Error(
                "All concurrent runners exited before one became ready",
              ),
            );
        });
      for (const child of children)
        child.stdout?.on("data", (x: Buffer) => {
          if (x.toString().includes("ready")) resolve(child);
        });
    });
    const losers = children.filter((child) => child !== readyChild);
    const loserCodes = await Promise.all(losers.map(waitExit));
    assert.equal(readyChild.exitCode, null);
    assert.deepEqual(loserCodes.sort(), [3, 3, 3, 3]);
    const token = readFileSync(join(dir, "runner.token"), "utf8");
    assert.deepEqual(
      (await ask(socket, [hello(token), { method: "ping", id: "p" }]))[1]
        ?.result,
      { pong: true },
    );
    await stop(readyChild);
  } finally {
    for (const child of children)
      if (child.exitCode === null) await stop(child, "SIGKILL");
    rmTemp(dir);
  }
});

test("reports oversized Unix socket paths", async () => {
  if (process.platform === "win32") return;
  const dir = temp();
  let child: ChildProcess | undefined;
  try {
    const socket = join(dir, "x".repeat(104));
    child = spawn(
      process.execPath,
      [entry, "--data-dir", dir, "--socket", socket],
      {
        stdio: ["ignore", "ignore", "pipe"],
      },
    );
    let stderr = "";
    child.stderr?.setEncoding("utf8");
    child.stderr?.on("data", (x: string) => {
      stderr += x;
    });
    const code = await new Promise<number | null>((r) =>
      child?.once("exit", r),
    );
    assert.equal(code, 2);
    assert.match(stderr, /shorter than 104 bytes/);
    child = undefined;
  } finally {
    if (child) await stop(child, "SIGKILL");
    rmTemp(dir);
  }
});

test("no TCP listener on macOS (lsof), skipped elsewhere", async () => {
  if (process.platform !== "darwin") return;
  const dir = temp();
  const socket = socketFor(dir);
  let child: ChildProcess | undefined;
  try {
    child = await start(dir, socket);
    const { execFile } = await import("node:child_process");
    const out = await new Promise<string>((resolve) => {
      execFile(
        "lsof",
        ["-nP", "-a", "-p", String(child!.pid), "-iTCP", "-sTCP:LISTEN"],
        (err, stdout) => resolve(stdout ?? ""),
      );
    });
    assert.equal(out.trim(), "", `unexpected TCP listener: ${out}`);
  } finally {
    if (child) await stop(child);
    rmTemp(dir);
  }
});

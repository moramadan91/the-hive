import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn, type ChildProcess } from "node:child_process";
import { readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { ask, entry, hello, start, stop, temp } from "./helpers.ts";

test("rejects missing and wrong tokens and a live second instance", async () => {
  const dir = temp();
  const socket = join(dir, "s.sock");
  let child: ChildProcess | undefined;
  let second: ChildProcess | undefined;
  try {
    child = await start(dir, socket);
    await assert.rejects(ask(socket, [{ method: "ping", id: "p" }]));
    await assert.rejects(ask(socket, [hello("00".repeat(32))]));
    second = spawn(
      process.execPath,
      [entry, "--data-dir", dir, "--socket", socket],
      { stdio: "ignore" },
    );
    const code = await new Promise<number | null>((r) =>
      second?.once("exit", r),
    );
    assert.equal(code, 3);
    second = undefined;
    assert.equal(readFileSync(join(dir, "runner.token"), "utf8").length, 64);
  } finally {
    if (second) await stop(second, "SIGKILL");
    if (child) await stop(child);
    rmSync(dir, { recursive: true, force: true });
  }
});

test("ask rejects when server closes before all replies", async () => {
  const dir = temp();
  const socket = join(dir, "s.sock");
  let child: ChildProcess | undefined;
  try {
    child = await start(dir, socket);
    // Wrong token: server destroys after hello, so second reply never arrives.
    await assert.rejects(
      ask(socket, [hello("00".repeat(32)), { method: "ping", id: "p" }]),
      /closed before all replies/,
    );
  } finally {
    if (child) await stop(child);
    rmSync(dir, { recursive: true, force: true });
  }
});

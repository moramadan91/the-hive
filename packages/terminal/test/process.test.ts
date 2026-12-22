import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { killIfSame, startProcess } from "../src/index.ts";

const start = (
  args: string[],
  options: Partial<Parameters<typeof startProcess>[0]> = {},
) =>
  startProcess({
    executable: process.execPath,
    args,
    cwd: process.cwd(),
    env: process.env as Record<string, string>,
    timeLimitMs: 20_000,
    silenceLimitMs: 20_000,
    onOutput() {},
    ...options,
  });
const alive = (pid: number) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
};
const posix = { skip: process.platform === "win32" };

test("a program that does not exist is an outcome, not a crash", async () => {
  const proc = start([], { executable: "/no/such/program" });
  assert.equal((await proc.done).reason, "spawn_failed");
  assert.equal(await proc.started, null);
});

test("silence ends a process", async () => {
  const proc = start(["-e", "setInterval(()=>{},1000)"], {
    silenceLimitMs: 150,
  });
  assert.equal((await proc.done).reason, "silence_limit");
});

test("output split inside a character arrives whole", async () => {
  let text = "";
  const script =
    "const b=Buffer.from('مرحبا');process.stdout.write(b.subarray(0,3));setTimeout(()=>process.stdout.write(b.subarray(3)),80)";
  await start(["-e", script], { onOutput: (part) => (text += part) }).done;
  assert.equal(text, "مرحبا");
});

test("a cancel also ends a stubborn grandchild", posix, async () => {
  const dir = mkdtempSync(join(tmpdir(), "hive-proc-"));
  try {
    let ready = () => {};
    const isReady = new Promise<void>((resolve) => (ready = resolve));
    const proc = start(
      [
        "-c",
        `(trap '' TERM; while :; do sleep 0.1; done) >/dev/null 2>&1 & echo $! > '${dir}/pid'; echo up; wait`,
      ],
      { executable: "/bin/sh", onOutput: () => ready() },
    );
    await isReady;
    proc.cancel();
    assert.equal((await proc.done).reason, "cancelled");
    const pid = Number(readFileSync(join(dir, "pid"), "utf8"));
    // A killed process keeps its id for a moment, until the system reaps it.
    for (let i = 0; i < 50 && alive(pid); i++)
      await new Promise((resolve) => setTimeout(resolve, 10));
    assert.equal(alive(pid), false);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test(
  "a background child does not outlive a finished command",
  posix,
  async () => {
    let text = "";
    const proc = start(["-c", "sleep 30 & echo $!"], {
      executable: "/bin/sh",
      onOutput: (part) => (text += part),
    });
    const outcome = await proc.done;
    assert.deepEqual([outcome.reason, outcome.exit_code], ["exited", 0]);
    // On a busy computer the system removes a killed process a moment later.
    for (let i = 0; i < 100 && alive(Number(text)); i++)
      await new Promise((r) => setTimeout(r, 20));
    assert.equal(alive(Number(text)), false);
  },
);

test(
  "only the very same process is killed after a restart",
  posix,
  async () => {
    const child = spawn("/bin/sleep", ["30"], { detached: true });
    const ended = new Promise((resolve) => child.once("exit", resolve));
    assert.equal(await killIfSame(child.pid!, "another time"), false);
    assert.equal(alive(child.pid!), true);
    const { execFileSync } = await import("node:child_process");
    const started = execFileSync(
      "/bin/ps",
      ["-o", "lstart=", "-p", String(child.pid)],
      { encoding: "utf8", env: { ...process.env, LC_ALL: "C" } },
    ).trim();
    assert.equal(await killIfSame(child.pid!, started), true);
    await ended;
  },
);

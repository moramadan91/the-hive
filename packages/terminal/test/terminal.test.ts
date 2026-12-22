import { test } from "node:test";
import assert from "node:assert/strict";
import { openTerminal, startProcess, buildEnv } from "../src/index.ts";

const shell =
  process.platform === "win32" ? (process.env.ComSpec ?? "cmd.exe") : "/bin/sh";

test("terminal echoes, tracks offsets, truncates and wakes a reader", async () => {
  const terminal = openTerminal({
    shell,
    args: [],
    cwd: process.cwd(),
    env: process.env as Record<string, string>,
    cols: 80,
    rows: 24,
  });
  const waiting = terminal.read(0, 1500);
  terminal.write(
    process.platform === "win32" ? "echo hive\r" : "printf 'hive\\n'\n",
  );
  let { data, next } = await waiting;
  assert.equal(next, data.length);
  for (let i = 0; i < 20 && !data.includes("hive"); i++) {
    const chunk = await terminal.read(next, 500);
    data += chunk.data;
    next = chunk.next;
  }
  assert.match(data, /hive/);
  await terminal.close();
  assert.equal(terminal.exited, true);
});

test("managed process returns output and exit code", async () => {
  const chunks: string[] = [];
  const proc = startProcess({
    executable: process.execPath,
    args: [
      "-e",
      "process.stdout.write('out');process.stderr.write('err');setTimeout(()=>{},100)",
    ],
    cwd: process.cwd(),
    env: process.env as Record<string, string>,
    timeLimitMs: 5000,
    silenceLimitMs: 5000,
    onOutput: (s) => chunks.push(s),
  });
  const result = await proc.done;
  assert.equal(result.exit_code, 0);
  assert.equal(result.reason, "exited");
  assert.match(chunks.join(""), /out/);
  assert.match(chunks.join(""), /err/);
  assert.ok(
    typeof (await proc.started) === "string" || (await proc.started) === null,
  );
});

test("managed process writes provided stdin", async () => {
  let output = "";
  const proc = startProcess({
    executable: process.execPath,
    args: [
      "-e",
      "process.stdin.setEncoding('utf8');process.stdin.on('data',d=>process.stdout.write(d))",
    ],
    cwd: process.cwd(),
    env: process.env as Record<string, string>,
    stdin: "stdin payload",
    timeLimitMs: 5000,
    silenceLimitMs: 5000,
    onOutput: (s, stream) => {
      if (stream === "stdout") output += s;
    },
  });
  assert.equal((await proc.done).exit_code, 0);
  assert.equal(output, "stdin payload");
});

test("cancel and time limits stop processes; environment is allow listed", async () => {
  const child = startProcess({
    executable: process.execPath,
    args: ["-e", "setInterval(()=>{},1000)"],
    cwd: process.cwd(),
    env: process.env as Record<string, string>,
    timeLimitMs: 10000,
    silenceLimitMs: 10000,
    onOutput() {},
  });
  child.cancel();
  child.cancel();
  assert.equal((await child.done).reason, "cancelled");
  const limited = startProcess({
    executable: process.execPath,
    args: ["-e", "setInterval(()=>{},1000)"],
    cwd: process.cwd(),
    env: process.env as Record<string, string>,
    timeLimitMs: 100,
    silenceLimitMs: 5000,
    onOutput() {},
  });
  assert.equal((await limited.done).reason, "time_limit");
  const env = buildEnv(
    { HOME: "/tmp", OPENAI_API_KEY: "bad", LC_ALL: "C", PATH: "old" },
    "new",
  );
  assert.deepEqual(
    env,
    process.platform === "win32"
      ? { HOME: "/tmp", PATH: "new" }
      : { HOME: "/tmp", LC_ALL: "C", PATH: "new" },
  );
});

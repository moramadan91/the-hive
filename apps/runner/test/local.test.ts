import { test } from "node:test";
import assert from "node:assert/strict";
import {
  existsSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ask, hello, socketFor, start, stop } from "./helpers.ts";

test("local project, settings, request ordering, and shutdown contract", async () => {
  const data = mkdtempSync(join(tmpdir(), "hive-local-"));
  const repo = mkdtempSync(join(tmpdir(), "hive-project-"));
  let child: Awaited<ReturnType<typeof start>> | undefined;
  try {
    const git = await import("node:child_process");
    git.execFileSync("git", ["init", "-b", "test"], {
      cwd: repo,
      stdio: "ignore",
    });
    git.execFileSync(
      "git",
      [
        "-c",
        "user.name=Test",
        "-c",
        "user.email=test@example.invalid",
        "commit",
        "--allow-empty",
        "-m",
        "init",
      ],
      { cwd: repo, stdio: "ignore" },
    );
    const socket = socketFor(data);
    child = await start(data, socket);
    const token = readFileSync(join(data, "runner.token"), "utf8");
    const responses = await ask(socket, [
      hello(token),
      { method: "projects.add", id: "p", path: repo },
      { method: "ping", id: "slow" },
      { method: "status", id: "fast" },
    ]);
    assert.equal(
      (responses[1]?.result as { default_branch: string }).default_branch,
      "test",
    );
    assert.equal(responses[2]?.id, "slow");
    assert.equal(responses[3]?.id, "fast");
    const shutdown = await ask(socket, [
      hello(token),
      { method: "shutdown", id: "q" },
    ]);
    assert.equal(
      (shutdown[1]?.result as { shuttingDown: boolean }).shuttingDown,
      true,
    );
  } finally {
    await stop(child);
    rmSync(data, { recursive: true, force: true });
    rmSync(repo, { recursive: true, force: true });
  }
});

test("a run, its copy, a terminal and the limits work over the socket", async () => {
  const data = mkdtempSync(join(tmpdir(), "hive-local-"));
  const repo = mkdtempSync(join(tmpdir(), "hive-project-"));
  let child: Awaited<ReturnType<typeof start>> | undefined;
  try {
    const { execFileSync } = await import("node:child_process");
    const git = (...args: string[]) =>
      execFileSync(
        "git",
        ["-c", "user.name=T", "-c", "user.email=t@example.invalid", ...args],
        { cwd: repo, stdio: "ignore" },
      );
    git("init", "-b", "main");
    writeFileSync(join(repo, "a.txt"), "one\n");
    git("add", ".");
    git("commit", "-m", "first");
    const socket = socketFor(data);
    child = await start(data, socket);
    const token = readFileSync(join(data, "runner.token"), "utf8");
    const call = async (method: string, input: object = {}) => {
      const reply = (
        await ask(socket, [hello(token), { method, id: "x", ...input }])
      )[1]!;
      return (reply.result ?? reply.error) as any;
    };
    const until = async (done: (row: any) => boolean) => {
      // Long, because Windows test machines start programs slowly.
      for (let i = 0; i < 500; i++) {
        const row = (await call("runs.list"))[0];
        if (done(row)) return row;
        await new Promise((resolve) => setTimeout(resolve, 50));
      }
      throw new Error("The run did not get there");
    };
    const projectId = (await call("projects.add", { path: repo })).id;
    assert.equal((await call("projects.list"))[0].git, true);

    const { id: runId } = await call("runs.start", {
      projectId,
      command: "echo two> b.txt && echo made it",
      isolated: true,
    });
    const run = await until((row) => row.ended_at);
    assert.deepEqual([run.status, run.exit_code], ["COMPLETED", 0]);
    assert.match((await call("runs.log", { runId, after: 0 })).data, /made it/);
    assert.equal(existsSync(join(repo, "b.txt")), false);
    const worktreeId = run.worktree_id;
    const tree = { projectId, worktreeId };
    assert.deepEqual(
      (await call("git.status", tree)).files.map((f: any) => f.path),
      ["b.txt"],
    );
    assert.match(
      (await call("git.diff", { ...tree, path: "b.txt" })).text,
      /^\+two/m,
    );
    assert.equal((await call("runs.remove", { runId })).code, "RUN_HAS_COPY");
    const remove = (discard: boolean) =>
      call("worktrees.remove", { worktreeId, discard });
    assert.equal((await remove(false)).code, "WORKTREE_HAS_WORK");

    const opened = await call("terminal.open", { ...tree, cols: 80, rows: 24 });
    assert.equal((await remove(true)).code, "WORKTREE_IN_USE");
    const terminalId = opened.id;
    await call("terminal.write", { terminalId, data: "echo hi-$((40+2))\r" });
    let text = "";
    for (let i = 0, after = 0; i < 40 && !text.includes("hi-42"); i++) {
      const part = await call("terminal.read", {
        terminalId,
        after,
        waitMs: 500,
      });
      text += part.data;
      after = part.next;
    }
    if (process.platform !== "win32") assert.match(text, /hi-42/);
    await call("terminal.close", { terminalId });
    assert.deepEqual(await remove(true), { removed: true });
    assert.equal(existsSync(run.cwd), false);
    assert.equal((await call("runs.remove", { runId })).removed, true);

    await call("runs.start", {
      projectId,
      command: `"${process.execPath}" -e "setInterval(()=>{},1000)"`,
      isolated: false,
    });
    await until((row) => row.status === "RUNNING");
    assert.equal(
      (await call("projects.remove", { projectId })).code,
      "PROJECT_IN_USE",
    );
    assert.equal(
      (await call("settings.set", { parallel_runs: 3 })).parallel_runs,
      3,
    );
    // Quitting ends the command and says so after the restart.
    await call("shutdown");
    await new Promise((resolve) =>
      child!.exitCode === null ? child!.once("exit", resolve) : resolve(0),
    );
    child = await start(data, socket);
    const again = readFileSync(join(data, "runner.token"), "utf8");
    const [, list] = await ask(socket, [
      hello(again),
      { method: "runs.list", id: "x" },
    ]);
    const row = (list!.result as any)[0];
    assert.deepEqual([row.status, row.reason], ["BLOCKED", "device_restarted"]);
  } finally {
    await stop(child);
    rmSync(data, { recursive: true, force: true });
    rmSync(repo, { recursive: true, force: true });
  }
});

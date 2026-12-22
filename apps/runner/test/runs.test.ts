import { test } from "node:test";
import assert from "node:assert/strict";
import {
  mkdtempSync,
  mkdirSync,
  rmSync,
  writeFileSync,
  readFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { openDatabase } from "@the-hive/database";
import { Runs, type RunRow } from "../src/runs.ts";
import { setSettings } from "../src/settings.ts";
import type { Git } from "../src/common.ts";

// Long, because Windows test machines start programs slowly.
const wait = async (fn: () => boolean, ms = 20000) => {
  const until = Date.now() + ms;
  while (Date.now() < until) {
    if (fn()) return;
    await new Promise((r) => setTimeout(r, 15));
  }
  assert.fail("timed out waiting for run");
};
function fixture(parallel = 2, gitFn?: () => Promise<Git | null>) {
  const dir = mkdtempSync(join(tmpdir(), "hive-runs-")),
    db = openDatabase(join(dir, "db.sqlite")),
    project = join(dir, "project");
  mkdirSync(project);
  db.prepare(
    "INSERT INTO projects(id,name,root_path) VALUES('project-12345678','test',?)",
  ).run(project);
  setSettings(db, {
    parallel_runs: parallel,
    time_limit_min: 1,
    silence_limit_min: 1,
    retention_days: 30,
  });
  const env = async () => ({ ...process.env }) as Record<string, string>;
  const git =
    gitFn ??
    (async () => {
      const path =
        process.platform === "win32"
          ? spawnSync("where", ["git"], { encoding: "utf8" })
              .stdout.split("\n")[0]!
              .trim()
          : "/usr/bin/git";
      return (await import("../src/workspaces.ts")).gitFor(path, await env());
    });
  const runs = new Runs({
    db,
    dataDir: dir,
    worktreeRoot: join(dir, "worktrees"),
    env,
    git,
  });
  return {
    dir,
    db,
    project,
    runs,
    close() {
      try {
        db.close();
      } finally {
        rmSync(dir, { recursive: true, force: true });
      }
    },
  };
}
function cmd(code: string) {
  return `"${process.execPath}" -e "${code.replaceAll('"', '\\"')}"`;
}
function git(cwd: string, ...args: string[]) {
  const r = spawnSync("git", args, { cwd, encoding: "utf8" });
  assert.equal(r.status, 0, r.stderr);
  return r.stdout.trim();
}
async function finish(runs: Runs, row: RunRow) {
  await wait(() => !!runs.list().find((x) => x.id === row.id)?.ended_at);
  return runs.list().find((x) => x.id === row.id)!;
}

test("success, nonzero exit and secret redaction", async () => {
  const f = fixture();
  try {
    const ok = await f.runs.start(
      "project-12345678",
      cmd("console.log('ok')"),
      false,
    );
    assert.equal((await finish(f.runs, ok)).status, "COMPLETED");
    const bad = await f.runs.start(
      "project-12345678",
      cmd("process.exit(7)"),
      false,
    );
    const b = await finish(f.runs, bad);
    assert.equal(b.status, "FAILED");
    assert.equal(b.reason, null);
    assert.equal(b.exit_code, 7);
    const secret = "sk-" + "abcdefghijklmnop";
    const s = await f.runs.start(
      "project-12345678",
      cmd(`console.log('${secret}')`),
      false,
    );
    await finish(f.runs, s);
    const raw = readFileSync(join(f.dir, "logs", `${s.id}.log`), "utf8");
    assert.equal(raw.includes(secret), false);
    assert.equal(
      f.runs
        .list()
        .find((x) => x.id === s.id)!
        .command.includes(secret),
      false,
    );
  } finally {
    f.close();
  }
});

test("isolated run changes worktree, leaves project alone; logs read UTF-8 ranges", async () => {
  const f = fixture();
  try {
    git(f.project, "init", "-b", "main");
    git(f.project, "config", "user.email", "a@b.c");
    git(f.project, "config", "user.name", "Test");
    writeFileSync(join(f.project, "a.txt"), "base\n");
    git(f.project, "add", ".");
    git(f.project, "commit", "-m", "base");
    const cmdText = cmd(
      "require('fs').writeFileSync('changed.txt','yes'); console.log('🙂done')",
    );
    const row = await f.runs.start("project-12345678", cmdText, true);
    const ended = await finish(f.runs, row);
    assert.equal(ended.status, "COMPLETED");
    assert.equal(readFileSync(join(f.project, "a.txt"), "utf8"), "base\n");
    const wt = f.db
      .prepare("SELECT path FROM worktrees WHERE run_id=?")
      .get(row.id) as { path: string };
    assert.equal(readFileSync(join(wt.path, "changed.txt"), "utf8"), "yes");
    const whole = f.runs.log(row.id, 0);
    assert.match(whole.data, /🙂done/);
    for (let i = 0; i < Buffer.byteLength(whole.data);) {
      const piece = f.runs.log(row.id, i);
      assert.equal(Buffer.from(piece.data).toString("utf8"), piece.data);
      i = piece.next;
      if (i === whole.size) break;
      assert.ok(i > 0);
    }
    assert.throws(() => f.runs.remove(row.id), { code: "RUN_HAS_COPY" });
  } finally {
    f.close();
  }
});

test("queued cancel, parallel limit and setting changes", async () => {
  const f = fixture(2);
  try {
    const blocker = "await new Promise(r=>setTimeout(r,250))";
    const a = await f.runs.start("project-12345678", cmd(blocker), false),
      b = await f.runs.start("project-12345678", cmd(blocker), false),
      c = await f.runs.start("project-12345678", cmd(blocker), false);
    assert.equal(c.status, "QUEUED");
    const cancelled = await f.runs.cancel(c.id);
    assert.equal(cancelled.status, "CANCELLED");
    await finish(f.runs, a);
    await finish(f.runs, b);
    const longer = "await new Promise(r=>setTimeout(r,500))";
    const d = await f.runs.start("project-12345678", cmd(longer), false);
    const e = await f.runs.start("project-12345678", cmd(longer), false);
    const g = await f.runs.start("project-12345678", cmd(longer), false);
    assert.equal(g.status, "QUEUED");
    setSettings(f.db, { parallel_runs: 3 });
    f.runs.settingsChanged();
    await finish(f.runs, d);
    await finish(f.runs, e);
    await finish(f.runs, g);
    assert.equal(f.runs.hasActive({ projectId: "project-12345678" }), false);
  } finally {
    f.close();
  }
});

test("running cancellation stops the process group, including a grandchild", async () => {
  const f = fixture();
  try {
    const row = await f.runs.start(
      "project-12345678",
      cmd(
        "require('child_process').spawn(process.execPath,['-e','setTimeout(()=>{},10000)'],{stdio:'ignore'}); setTimeout(()=>{},10000)",
      ),
      false,
    );
    await wait(
      () => f.runs.list().find((x) => x.id === row.id)?.status === "RUNNING",
    );
    assert.throws(() => f.runs.remove(row.id), { code: "RUN_ACTIVE" });
    await f.runs.cancel(row.id);
    const ended = await finish(f.runs, row);
    assert.equal(ended.status, "CANCELLED");
    assert.equal(ended.reason, "user_cancelled");
    assert.equal(f.runs.hasActive({ projectId: "project-12345678" }), false);
  } finally {
    f.close();
  }
});

test("cancel preparing worktree waits and removes it", async () => {
  const base = fixture();
  git(base.project, "init", "-b", "main");
  git(base.project, "config", "user.email", "a@b.c");
  git(base.project, "config", "user.name", "Test");
  writeFileSync(join(base.project, "a"), "a");
  git(base.project, "add", ".");
  git(base.project, "commit", "-m", "base");
  let release!: () => void, entered!: () => void;
  const enteredPromise = new Promise<void>((r) => (entered = r)),
    gate = new Promise<void>((r) => (release = r));
  const real = await base.runs.start.bind(base.runs);
  void real;
  const fake = {
    root: async () => base.project,
    head: async () => "a".repeat(40),
    addWorktree: async () => {
      entered();
      await gate;
    },
    removeWorktree: async () => {},
    branch: async () => null,
    status: async () => ({ files: [], truncated: false }),
    diff: async () => ({ text: "", truncated: false, binary: false }),
    worktreeState: async () => ({ dirty: false, unmerged: 0 }),
  } as unknown as Git;
  base.close();
  const f = fixture(1, async () => fake);
  try {
    git(f.project, "init", "-b", "main");
    git(f.project, "config", "user.email", "a@b.c");
    git(f.project, "config", "user.name", "Test");
    writeFileSync(join(f.project, "a"), "a");
    git(f.project, "add", ".");
    git(f.project, "commit", "-m", "base");
    const row = await f.runs.start(
      "project-12345678",
      cmd("console.log('must not start')"),
      true,
    );
    await enteredPromise;
    assert.equal((await f.runs.cancel(row.id)).status, "PREPARING_WORKSPACE");
    release();
    const ended = await finish(f.runs, row);
    assert.equal(ended.status, "CANCELLED");
    assert.equal(ended.reason, "user_cancelled");
    assert.equal(
      f.db
        .prepare("SELECT count(*) n FROM worktrees WHERE run_id=?")
        .get(row.id)?.n,
      0,
    );
  } finally {
    release();
    f.close();
  }
});

test("log cap, remove rules, recovery retention and shutdown", async () => {
  const f = fixture();
  try {
    const r = await f.runs.start(
      "project-12345678",
      cmd("console.log('x'.repeat(11000000))"),
      false,
    );
    await finish(f.runs, r);
    const row = f.runs.list().find((x) => x.id === r.id)!;
    assert.equal(row.log_size, 10 * 1024 * 1024);
    const log = f.runs.log(r.id, row.log_size - 128).data;
    assert.equal((log.match(/log limit reached/g) ?? []).length, 1);
    assert.equal(f.runs.remove(r.id).removed, true);
    const plain = await f.runs.start(
      "project-12345678",
      cmd("console.log('x')"),
      false,
    );
    await finish(f.runs, plain);
    assert.equal(f.runs.remove(plain.id).removed, true);
    const old = await f.runs.start(
      "project-12345678",
      cmd("console.log('old')"),
      false,
    );
    await finish(f.runs, old);
    f.db
      .prepare("UPDATE runs SET ended_at='2000-01-01T00:00:00.000Z' WHERE id=?")
      .run(old.id);
    await f.runs.recover();
    assert.equal(
      f.db.prepare("SELECT 1 FROM runs WHERE id=?").get(old.id),
      undefined,
    );
    const active = await f.runs.start(
      "project-12345678",
      cmd("await new Promise(r=>setTimeout(r,5000))"),
      false,
    );
    await new Promise((r) => setTimeout(r, 50));
    const activePid = f.db
      .prepare("SELECT pid FROM runs WHERE id=?")
      .get(active.id) as { pid: number | null };
    await f.runs.shutdown();
    const blocked = f.runs.list().find((x) => x.id === active.id);
    assert.equal(blocked?.status, "BLOCKED");
    assert.equal(blocked?.reason, "device_restarted");
    if (activePid.pid) {
      let alive = false;
      try {
        process.kill(
          process.platform === "win32" ? activePid.pid : -activePid.pid,
          0,
        );
        alive = true;
      } catch {}
      assert.equal(alive, false);
    }
  } finally {
    f.close();
  }
});

test("a cancel while the agent program is looked up starts nothing", async () => {
  const x = fixture();
  try {
    let built = false;
    let release!: () => void;
    let asked!: () => void;
    const lookup = new Promise<void>((r) => (asked = r));
    const runs = new Runs({
      db: x.db,
      dataDir: x.dir,
      worktreeRoot: join(x.dir, "worktrees"),
      env: async () => process.env as Record<string, string>,
      git: async () => null,
      connections: {
        isConnected: () => true,
        markSignedOut: () => {},
        invocation: async () => {
          asked();
          await new Promise<void>((r) => (release = r));
          return {
            path: process.execPath,
            adapter: {
              buildInvocation: () => {
                built = true;
                throw new Error("must not get here");
              },
            } as never,
          };
        },
      },
    });
    const run = await runs.startAgent({
      projectId: "project-12345678",
      agentId: "codex",
      prompt: "x",
      access: "read",
      mayDelegate: false,
    });
    await lookup;
    await runs.cancel(run.id);
    release();
    for (let i = 0; i < 200 && !runs.list()[0]!.ended_at; i++)
      await new Promise((r) => setTimeout(r, 10));
    const row = runs.list()[0]!;
    assert.equal(row.status, "CANCELLED");
    assert.equal(built, false);
  } finally {
    x.close();
  }
});

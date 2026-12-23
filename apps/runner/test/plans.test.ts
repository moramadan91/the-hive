import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import {
  ask,
  hello,
  rmTemp,
  socketFor,
  start,
  stop,
  temp,
  waitExit,
} from "./helpers.ts";
import { makeFakes } from "./fake-agents.ts";
import { answerJson, orderTasks } from "../src/plans.ts";

type Answer = {
  text?: string;
  write?: Record<string, string>;
  fail?: string;
  hold?: boolean;
};
const git = (cwd: string, ...args: string[]) =>
  execFileSync(
    "git",
    ["-c", "user.name=T", "-c", "user.email=t@example.invalid", ...args],
    { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] },
  ).trim();
const task = (key: string, more: Record<string, unknown> = {}) => ({
  key,
  title: `Do ${key}`,
  instructions: `Write ${key}.txt`,
  criteria: [`${key}.txt exists`],
  files: [`${key}.txt`],
  depends_on: [],
  access: "edit",
  agent: "codex",
  ...more,
});
const planOf = (...tasks: unknown[]): Answer[] => [
  {
    text:
      "Here:\n```json\n" + JSON.stringify({ summary: "S", tasks }) + "\n```",
  },
];
const yes: Answer = { text: '{"verdict":"approve","notes":""}' };

async function world(answers: Record<string, Answer[]>, repoWithGit = true) {
  const data = temp("hive-plan-data-");
  const bins = temp("hive-plan-bins-");
  const repo = temp("hive-plan-repo-");
  makeFakes(bins);
  writeFileSync(join(bins, "answers.json"), JSON.stringify(answers));
  writeFileSync(join(repo, "a.txt"), "one\n");
  if (repoWithGit) {
    git(repo, "init", "-b", "main");
    git(repo, "config", "core.autocrlf", "false");
    git(repo, "add", ".");
    git(repo, "commit", "-m", "first");
  }
  const socket = socketFor(data);
  let child: Awaited<ReturnType<typeof start>>;
  let token = "";
  const call = async (method: string, fields: Record<string, unknown> = {}) =>
    (
      await ask(socket, [hello(token), { method, id: method, ...fields }])
    )[1] as any;
  const ok = async (method: string, fields: Record<string, unknown> = {}) => {
    const reply = await call(method, fields);
    assert.equal(reply.error, undefined, JSON.stringify(reply.error));
    return reply.result as any;
  };
  const boot = async () => {
    child = await start(data, socket, ["--agent-path", bins]);
    token = readFileSync(join(data, "runner.token"), "utf8");
  };
  const close = async () => {
    await call("shutdown").catch(() => {});
    await Promise.race([
      waitExit(child),
      new Promise((done) => setTimeout(done, 8000)),
    ]);
    await stop(child);
  };
  await boot();
  const projectId = (await ok("projects.add", { path: repo })).id;
  for (const agentId of ["codex", "claude"])
    await ok("agents.connect", { agentId, acknowledged: true });
  const until = async (id: string, check: (plan: any) => boolean) => {
    const end = Date.now() + 25000;
    for (;;) {
      const plan = (await ok("plans.list")).find((x: any) => x.id === id);
      if (check(plan)) return plan;
      if (Date.now() > end)
        throw new Error(`Timed out: ${JSON.stringify(plan, null, 1)}`);
      await new Promise((done) => setTimeout(done, 30));
    }
  };
  const status = (id: string, ...wanted: string[]) =>
    until(id, (plan) => wanted.includes(plan.status));
  const create = async (more: Record<string, unknown> = {}) => {
    const { id } = await ok("plans.create", {
      projectId,
      goal: "Goal",
      agentId: "claude",
      review: true,
      fallback: true,
      checkCommand: null,
      ...more,
    });
    return status(id, "WAITING_APPROVAL", "FAILED");
  };
  const approve = (plan: any, keys?: string[]) =>
    ok("plans.approve", {
      planId: plan.id,
      tasks: plan.tasks
        .filter((t: any) => !keys || keys.includes(t.key))
        .map((t: any) => ({ key: t.key, agentId: t.agent_id })),
    });
  const prompts = () =>
    readFileSync(join(bins, "record.jsonl"), "utf8")
      .trim()
      .split("\n")
      .map((line) => JSON.parse(line).prompt as string);
  return {
    repo,
    projectId,
    call,
    ok,
    boot,
    close,
    status,
    until,
    create,
    approve,
    prompts,
    async end() {
      await close();
      for (const dir of [data, bins, repo]) rmTemp(dir);
    },
  };
}

test("an answer is read with or without words around it", () => {
  assert.deepEqual(answerJson('{"a":1}'), { a: 1 });
  assert.deepEqual(answerJson('Sure.\n```json\n{"a":1}\n```\nBye'), { a: 1 });
  assert.deepEqual(answerJson('Plan: {"a":{"b":2}} ok'), { a: { b: 2 } });
  assert.equal(answerJson("no plan"), null);
  assert.equal(answerJson("7"), null);
});

test("tasks are ordered, and edits of the same file wait", () => {
  const order = (...tasks: any[]) =>
    orderTasks(tasks)?.map((t) => [t.key, t.depends_on]);
  assert.deepEqual(order(task("b", { depends_on: ["a"] }), task("a")), [
    ["a", []],
    ["b", ["a"]],
  ]);
  assert.deepEqual(
    order(
      task("a", { files: ["src"] }),
      task("b", { files: ["./src/x.ts"] }),
      task("c", { files: ["srcs/x.ts"] }),
      task("d", { files: [] }),
      task("e", { files: ["src"], access: "read" }),
    ),
    [
      ["a", []],
      ["b", ["a"]],
      ["c", []],
      ["d", ["a", "b", "c"]],
      ["e", []],
    ],
  );
  assert.equal(
    order(task("a", { depends_on: ["b"] }), task("b", { depends_on: ["a"] })),
    undefined,
  );
  assert.equal(order(task("a"), task("a")), undefined);
  assert.equal(order(task("a", { depends_on: ["z"] })), undefined);
});

test("a plan runs, is reviewed and checked, and is added only when approved", async () => {
  const w = await world({
    "Plan: Goal": planOf(
      task("x"),
      task("y"),
      task("z", { depends_on: ["x", "y"] }),
    ),
    "Do x": [{ write: { "x.txt": "x\n" }, text: "Wrote x." }],
    "Do y": [{ write: { "y.txt": "y\n" } }],
    "Do z": [{ write: { "z.txt": "z\n" } }],
    "Review: Do x": [yes],
    "Review: Do y": [yes],
    "Review: Do z": [yes],
  });
  try {
    const plan = await w.create({
      checkCommand:
        process.platform === "win32"
          ? "dir x.txt y.txt z.txt"
          : "ls x.txt y.txt z.txt",
    });
    assert.equal(plan.status, "WAITING_APPROVAL");
    assert.equal(plan.summary, "S");
    // Nothing ran yet, and there is no copy.
    assert.equal((await w.ok("runs.list")).length, 1);
    assert.equal((await w.ok("worktrees.list")).length, 0);
    await w.approve(plan);
    const ready = await w.status(plan.id, "READY", "PAUSED");
    assert.equal(ready.status, "READY", JSON.stringify(ready));
    assert.equal(ready.check_exit, 0);
    assert.deepEqual(
      ready.tasks.map((t: any) => [t.status, t.note]),
      Array(3).fill(["DONE", "Reviewed by Claude Code."]),
    );
    assert.equal(existsSync(join(w.repo, "x.txt")), false);
    // The copies of the tasks are gone, the plan's own is left.
    const copies = await w.ok("worktrees.list");
    assert.equal(copies.length, 1);
    const last = w.prompts().find((p) => p.startsWith("Do z"))!;
    assert.match(last, /Do x: Wrote x\./);
    const review = w.prompts().find((p) => p.startsWith("Review: Do x"))!;
    assert.match(review, /\+x/);

    const seen = await w.ok("plans.review", { planId: plan.id });
    assert.deepEqual([seen.branch, seen.files], ["main", 3]);
    const stale = await w.call("plans.apply", {
      planId: plan.id,
      branch: "main",
      commit: "0".repeat(40),
    });
    assert.equal(stale.error.code, "INVALID_REQUEST");
    git(w.repo, "switch", "-c", "other");
    const moved = await w.call("plans.apply", {
      planId: plan.id,
      branch: "main",
      commit: seen.commit,
    });
    assert.equal(moved.error.code, "INVALID_REQUEST");
    git(w.repo, "switch", "main");
    assert.equal(existsSync(join(w.repo, "x.txt")), false);
    const applied = await w.ok("plans.apply", {
      planId: plan.id,
      branch: "main",
      commit: seen.commit,
    });
    assert.equal(applied.status, "APPLIED");
    for (const name of ["x", "y", "z"])
      assert.equal(
        readFileSync(join(w.repo, `${name}.txt`), "utf8"),
        `${name}\n`,
      );
    assert.equal(git(w.repo, "status", "--porcelain"), "");
    assert.equal(git(w.repo, "branch", "--list", "the-hive/*"), "");
    assert.equal((await w.ok("worktrees.list")).length, 0);
    await w.ok("plans.remove", { planId: plan.id });
    assert.deepEqual(await w.ok("plans.list"), []);
  } finally {
    await w.end();
  }
});

test("a review asks for a correction once, then the task fails and can be tried again", async () => {
  const no: Answer = { text: '{"verdict":"changes","notes":"Add a line"}' };
  const w = await world({
    "Plan: Goal": planOf(task("x")),
    "Do x": [
      { write: { "x.txt": "1\n" } },
      { write: { "x.txt": "2\n" } },
      { write: { "x.txt": "3\n" } },
    ],
    "Review: Do x": [no, no, yes],
  });
  try {
    const plan = await w.create();
    await w.approve(plan);
    const paused = await w.status(plan.id, "PAUSED", "READY");
    assert.equal(paused.status, "PAUSED");
    assert.equal(paused.tasks[0].status, "FAILED");
    assert.match(paused.tasks[0].note, /still asks for changes: Add a line/);
    const correction = w.prompts().filter((p) => p.startsWith("Do x"))[1]!;
    assert.match(correction, /A reviewer asks for corrections:\nAdd a line/);
    // The rejected work is kept, and so is the plan's copy while it is open.
    assert.equal((await w.ok("worktrees.list")).length, 2);
    const refused = await w.call("worktrees.remove", {
      worktreeId: paused.worktree_id,
      discard: true,
    });
    assert.equal(refused.error.code, "WORKTREE_IN_USE");
    await w.ok("plans.retry", { planId: plan.id, key: "x" });
    const ready = await w.status(plan.id, "READY", "PAUSED");
    assert.equal(ready.status, "READY", JSON.stringify(ready.tasks));
  } finally {
    await w.end();
  }
});

test("another agent takes over at a plan limit, unless the person said no", async () => {
  const w = await world({
    "Plan: Goal": planOf(task("x")),
    "Do x": [
      { fail: "You've hit your usage limit" },
      { write: { "x.txt": "x\n" } },
      { fail: "You've hit your usage limit" },
    ],
    "Review: Do x": [yes],
  });
  try {
    const plan = await w.create();
    await w.approve(plan);
    const ready = await w.status(plan.id, "READY", "PAUSED");
    assert.equal(ready.status, "READY", JSON.stringify(ready.tasks));
    assert.equal(ready.tasks[0].agent_id, "claude");
    assert.deepEqual(ready.tasks[0].tried, ["codex"]);
    const second = await w.create({ fallback: false });
    await w.approve(second);
    const paused = await w.status(second.id, "PAUSED", "READY");
    assert.equal(paused.status, "PAUSED");
    assert.match(paused.tasks[0].note, /reached its plan limit/);
    await w.ok("plans.skip", { planId: second.id, key: "x" });
    await w.status(second.id, "COMPLETED");
  } finally {
    await w.end();
  }
});

test("an answer that is no plan, or edits without Git, never gets to approval", async () => {
  const w = await world(
    {
      "Plan: Goal": [{ text: "I would start with the tests." }],
      "Plan: Edit": planOf(task("x")),
      "Plan: Look": planOf(task("x", { access: "read", agent: "nobody" })),
      "Do x": [{ text: "It is fine." }],
    },
    false,
  );
  try {
    assert.equal((await w.create()).status, "FAILED");
    assert.match((await w.create({ goal: "Edit" })).error, /Git/);
    const look = await w.create({ goal: "Look" });
    assert.equal(look.tasks[0].agent_id, "claude");
    await w.approve(look);
    const done = await w.status(look.id, "COMPLETED", "PAUSED");
    assert.equal(done.status, "COMPLETED");
    assert.equal(done.tasks[0].summary, "It is fine.");
  } finally {
    await w.end();
  }
});

test("a plan survives closing the app, and cancel stops its agents", async () => {
  const w = await world({
    "Plan: Goal": planOf(task("x"), task("y")),
    "Do x": [{ write: { "x.txt": "x\n" } }],
    "Do y": [{ hold: true }, { hold: true }],
    "Review: Do x": [yes],
  });
  try {
    const plan = await w.create();
    await w.approve(plan);
    await w.until(plan.id, (p) => p.tasks[0].status === "DONE");
    await w.close();
    await w.boot();
    const back = await w.status(plan.id, "PAUSED");
    assert.deepEqual(
      back.tasks.map((t: any) => t.status),
      ["DONE", "WAITING"],
    );
    await w.ok("plans.resume", { planId: plan.id });
    const again = await w.until(
      plan.id,
      (p) => p.tasks[1].status === "RUNNING",
    );
    assert.equal(again.worktree_id, back.worktree_id);
    const removal = await w.call("runs.remove", { runId: plan.lead_run_id });
    assert.ok(removal.error);
    await w.ok("plans.cancel", { planId: plan.id });
    const cancelled = await w.status(plan.id, "CANCELLED");
    assert.equal(cancelled.tasks[1].status, "SKIPPED");
    const end = Date.now() + 10000;
    while ((await w.ok("runs.list")).some((r: any) => !r.ended_at)) {
      assert.ok(Date.now() < end, "The agent still runs");
      await new Promise((done) => setTimeout(done, 50));
    }
  } finally {
    await w.end();
  }
});

test("work that does not fit the project is refused and changes nothing", async () => {
  const w = await world({
    "Plan: Goal": planOf(task("a")),
    "Do a": [{ write: { "a.txt": "agent\n" } }],
  });
  try {
    const plan = await w.create({ review: false });
    await w.approve(plan);
    await w.status(plan.id, "READY");
    writeFileSync(join(w.repo, "a.txt"), "mine\n");
    const { branch, commit } = await w.ok("plans.review", { planId: plan.id });
    const apply = { planId: plan.id, branch, commit };
    assert.equal(
      (await w.call("plans.apply", apply)).error.code,
      "MERGE_CONFLICT",
    );
    git(w.repo, "commit", "-am", "mine");
    const head = git(w.repo, "rev-parse", "HEAD");
    assert.equal(
      (await w.call("plans.apply", apply)).error.code,
      "MERGE_CONFLICT",
    );
    assert.equal(git(w.repo, "rev-parse", "HEAD"), head);
    assert.equal(git(w.repo, "status", "--porcelain"), "");
    assert.equal(readFileSync(join(w.repo, "a.txt"), "utf8"), "mine\n");
    assert.equal((await w.status(plan.id, "READY")).status, "READY");
  } finally {
    await w.end();
  }
});

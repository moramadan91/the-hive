import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, readdirSync } from "node:fs";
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

type Reply = Record<string, any>;
type Ctx = {
  data: string;
  bins: string;
  repo: string;
  socket: string;
  token: string;
  projectId: string;
  extra: string[];
  child: Awaited<ReturnType<typeof start>> | undefined;
  call: (method: string, fields?: Record<string, unknown>) => Promise<Reply>;
  ok: (method: string, fields?: Record<string, unknown>) => Promise<any>;
};

const SECRET = ["sk", "ant", "1234567890abcdef"].join("-");
const FINAL = ["COMPLETED", "FAILED", "CANCELLED", "BLOCKED"];

async function poll<T>(
  fn: () => Promise<T | undefined> | T | undefined,
  ms = 20000,
): Promise<T> {
  const end = Date.now() + ms;
  for (;;) {
    const value = await fn();
    if (value !== undefined) return value;
    if (Date.now() > end) throw new Error("Timed out waiting");
    await new Promise((r) => setTimeout(r, 25));
  }
}

async function setup(connect = true): Promise<Ctx> {
  const data = temp("hive-task-data-");
  const bins = temp("hive-task-bins-");
  const repo = temp("hive-task-repo-");
  const extra: string[] = [];
  makeFakes(bins);
  const git = (...args: string[]) =>
    execFileSync(
      "git",
      ["-c", "user.name=T", "-c", "user.email=t@example.invalid", ...args],
      { cwd: repo, stdio: "ignore" },
    );
  git("init", "-b", "main");
  execFileSync("git", ["add", "."], { cwd: repo, stdio: "ignore" });
  // One commit, with a file so copies have content.
  const { writeFileSync } = await import("node:fs");
  writeFileSync(join(repo, "a.txt"), "one\n");
  git("add", ".");
  git("commit", "-m", "first");
  const socket = socketFor(data);
  const child = await start(data, socket, ["--agent-path", bins]);
  const token = readFileSync(join(data, "runner.token"), "utf8");
  const call = async (method: string, fields: Record<string, unknown> = {}) =>
    (await ask(socket, [hello(token), { method, id: method, ...fields }]))[1]!;
  const ok = async (
    method: string,
    fields: Record<string, unknown> = {},
  ): Promise<any> => {
    const reply = await call(method, fields);
    assert.equal(reply.error, undefined, JSON.stringify(reply.error));
    return reply.result;
  };
  const ctx: Ctx = {
    data,
    bins,
    repo,
    socket,
    token,
    projectId: "",
    extra,
    child,
    call,
    ok,
  };
  try {
    ctx.projectId = (await ok("projects.add", { path: repo })).id;
    if (connect) {
      await ok("agents.connect", { agentId: "codex", acknowledged: true });
      await ok("agents.connect", { agentId: "claude", acknowledged: true });
    }
    return ctx;
  } catch (error) {
    await cleanup(ctx);
    throw error;
  }
}

async function cleanup(ctx: Ctx): Promise<void> {
  // On Windows a signal ends the runner at once and leaves its agents behind.
  // The app asks it to shut down, so do the same.
  if (ctx.child && ctx.child.exitCode === null) {
    await ctx.call("shutdown").catch(() => {});
    await Promise.race([
      waitExit(ctx.child),
      new Promise((r) => setTimeout(r, 10000).unref()),
    ]);
  }
  await stop(ctx.child);
  rmTemp(ctx.data);
  rmTemp(ctx.bins);
  rmTemp(ctx.repo);
  for (const dir of ctx.extra) rmTemp(dir);
}

async function waitRun(ctx: Ctx, id: string): Promise<Reply> {
  return poll(async () => {
    const rows = (await ctx.ok("runs.list")) as Reply[];
    const row = rows.find((r) => r.id === id);
    return row && FINAL.includes(row.status) ? row : undefined;
  });
}

async function startTask(
  ctx: Ctx,
  fields: Record<string, unknown>,
): Promise<Reply> {
  const reply = await ctx.call("tasks.start", {
    projectId: ctx.projectId,
    prompt: "read it",
    access: "read",
    mayDelegate: false,
    ...fields,
  });
  assert.equal(reply.error, undefined, JSON.stringify(reply.error));
  return waitRun(ctx, reply.result.id);
}

function records(ctx: Ctx): Reply[] {
  const path = join(ctx.bins, "record.jsonl");
  if (!existsSync(path)) return [];
  return readFileSync(path, "utf8")
    .trim()
    .split("\n")
    .filter(Boolean)
    .map((line) => JSON.parse(line));
}

function mcpResults(ctx: Ctx): Reply[] {
  return JSON.parse(readFileSync(join(ctx.bins, "mcp.json"), "utf8"));
}

const delegateSteps = (steps: unknown[]) => JSON.stringify(steps);

test("not connected is refused", async () => {
  const ctx = await setup(false);
  try {
    const reply = await ctx.call("tasks.start", {
      projectId: ctx.projectId,
      agentId: "codex",
      prompt: "read it",
      access: "read",
      mayDelegate: false,
    });
    assert.equal(reply.error?.code, "NOT_CONNECTED");
  } finally {
    await cleanup(ctx);
  }
});

test("the chosen model and effort reach Claude and stay on the run", async () => {
  const ctx = await setup();
  try {
    const row = await startTask(ctx, {
      agentId: "claude",
      model: "claude-sonnet-5-6",
      effort: "low",
    });
    assert.deepEqual([row.model, row.effort], ["claude-sonnet-5-6", "low"]);
    assert.match(
      records(ctx).at(-1)!.argv.join(" "),
      /--model claude-sonnet-5-6 --effort low/,
    );
    for (const choice of [
      { agentId: "claude", model: "--mcp-config" },
      { agentId: "claude", effort: "silly" },
      { agentId: "codex", model: "claude-sonnet-5-6" },
      {
        agentId: "claude",
        model: "claude-haiku-4-5-20251001",
        effort: "low",
      },
    ]) {
      const reply = await ctx.call("tasks.start", {
        projectId: ctx.projectId,
        prompt: "read it",
        access: "read",
        mayDelegate: false,
        ...choice,
      });
      assert.equal(reply.error?.code, "INVALID_REQUEST");
    }
  } finally {
    await cleanup(ctx);
  }
});

test("read task completes with summary and tokens, prompt stays out of argv", async () => {
  const ctx = await setup();
  try {
    const prompt = "read-this-unique-prompt";
    const row = await startTask(ctx, { agentId: "codex", prompt });
    assert.equal(row.status, "COMPLETED");
    assert.equal(row.summary, "Done.");
    assert.equal(row.input_tokens, 5);
    assert.equal(row.output_tokens, 2);
    const seen = records(ctx).filter((r) => r.prompt === prompt);
    assert.ok(seen.length > 0);
    for (const r of seen)
      assert.equal(r.argv.join(" ").includes(prompt), false);
  } finally {
    await cleanup(ctx);
  }
});

test("edit task writes only in its copy", async () => {
  const ctx = await setup();
  try {
    const row = await startTask(ctx, {
      agentId: "codex",
      prompt: "edit the file",
      access: "edit",
    });
    assert.equal(row.status, "COMPLETED");
    assert.equal(existsSync(join(row.cwd, "made.txt")), true);
    assert.equal(existsSync(join(ctx.repo, "made.txt")), false);
  } finally {
    await cleanup(ctx);
  }
});

test("edit without Git gives NOT_GIT", async () => {
  const ctx = await setup();
  try {
    const plain = temp("hive-plain-");
    ctx.extra.push(plain);
    const project = await ctx.ok("projects.add", { path: plain });
    const reply = await ctx.call("tasks.start", {
      projectId: project.id,
      agentId: "codex",
      prompt: "edit the file",
      access: "edit",
      mayDelegate: false,
    });
    assert.equal(reply.error?.code, "NOT_GIT");
  } finally {
    await cleanup(ctx);
  }
});

test("failure marks the agent signed_out", async () => {
  const ctx = await setup();
  try {
    const row = await startTask(ctx, { agentId: "codex", prompt: "fail now" });
    assert.equal(row.status, "FAILED");
    assert.equal(row.failure, "signed_out");
    const listed = (await ctx.ok("agents.list", { rescan: false })) as Reply[];
    assert.equal(listed.find((a) => a.id === "codex")?.state, "signed_out");
  } finally {
    await cleanup(ctx);
  }
});

test("secret is absent from log, summary and command", async () => {
  const ctx = await setup();
  try {
    const row = await startTask(ctx, {
      agentId: "codex",
      prompt: "secret please",
    });
    const log = await ctx.ok("runs.log", { runId: row.id, after: 0 });
    assert.equal(JSON.stringify(log).includes(SECRET), false);
    assert.equal((row.summary ?? "").includes(SECRET), false);
    assert.equal((row.command ?? "").includes(SECRET), false);
  } finally {
    await cleanup(ctx);
  }
});

test("delegation end to end, config mode and cleanup, desktop token forbidden", async () => {
  const ctx = await setup();
  try {
    await ctx.ok("settings.set", { parallel_runs: 1 });
    assert.equal((await ctx.call("mcp.agents")).error?.code, "FORBIDDEN");
    const lead = await startTask(ctx, {
      agentId: "claude",
      access: "read",
      mayDelegate: true,
      prompt: delegateSteps([
        { tool: "list_agents", args: {} },
        {
          tool: "delegate_task",
          args: { agent: "codex", task: "edit the file", access: "edit" },
        },
        { tool: "task_result", args: { task_id: "$task", wait_seconds: 50 } },
      ]),
    });
    assert.equal(lead.status, "COMPLETED");
    const saved = mcpResults(ctx);
    const delegated = saved.find((s) => s.tool === "task_result");
    assert.equal(delegated?.result?.status, "COMPLETED");
    assert.ok(JSON.stringify(delegated?.result?.files).includes("made.txt"));
    assert.ok(String(delegated?.result?.diff).includes("made.txt"));
    const rows = (await ctx.ok("runs.list")) as Reply[];
    const child = rows.find((r) => r.parent_run_id === lead.id);
    assert.ok(child);
    assert.equal(child.agent_id, "codex");
    if (process.platform !== "win32")
      assert.equal(readFileSync(join(ctx.bins, "mode.txt"), "utf8"), "600");
    const mcpDir = join(ctx.data, "mcp");
    assert.equal(existsSync(mcpDir) ? readdirSync(mcpDir).length : 0, 0);
  } finally {
    await cleanup(ctx);
  }
});

test("delegating to claude is refused", async () => {
  const ctx = await setup();
  try {
    const lead = await startTask(ctx, {
      agentId: "claude",
      access: "read",
      mayDelegate: true,
      prompt: delegateSteps([
        {
          tool: "delegate_task",
          args: { agent: "claude", task: "read it", access: "read" },
        },
      ]),
    });
    assert.equal(lead.status, "COMPLETED");
    const saved = mcpResults(ctx);
    assert.equal(saved.at(-1)?.isError, true);
  } finally {
    await cleanup(ctx);
  }
});

test("the 4th running child gives LIMIT_REACHED", async () => {
  const ctx = await setup();
  try {
    await startTask(ctx, {
      agentId: "claude",
      access: "read",
      mayDelegate: true,
      prompt: delegateSteps([
        ...[1, 2, 3, 4].map(() => ({
          tool: "delegate_task",
          args: { agent: "codex", task: "slow work", access: "read" },
        })),
      ]),
    });
    const saved = mcpResults(ctx).filter((s) => s.tool === "delegate_task");
    assert.equal(saved.length, 4);
    assert.ok(saved.slice(0, 3).every((s) => !s.isError));
    assert.equal(saved[3]?.isError, true);
    assert.match(JSON.stringify(saved[3]), /LIMIT_REACHED|limit/i);
  } finally {
    await cleanup(ctx);
  }
});

test("run token is refused for terminal.list while the lead holds and after it ends", async () => {
  const ctx = await setup();
  try {
    const reply = await ctx.call("tasks.start", {
      projectId: ctx.projectId,
      agentId: "claude",
      prompt: delegateSteps([{ hold: true }]),
      access: "read",
      mayDelegate: true,
    });
    const leadId = reply.result.id as string;
    const runToken = await poll(() => {
      const path = join(ctx.bins, "token.txt");
      return existsSync(path) && readFileSync(path, "utf8")
        ? readFileSync(path, "utf8")
        : undefined;
    });
    const attempt = async (tok: string) => {
      try {
        const replies = await ask(ctx.socket, [
          hello(tok),
          { method: "terminal.list", id: "t" },
        ]);
        return (replies[1]?.error ?? replies[0]?.error ?? null) as {
          code: string;
        } | null;
      } catch {
        return { code: "REFUSED" };
      }
    };
    assert.equal((await attempt(runToken))?.code, "FORBIDDEN");
    await ctx.ok("runs.cancel", { runId: leadId });
    await waitRun(ctx, leadId);
    assert.ok(await attempt(runToken));
  } finally {
    await cleanup(ctx);
  }
});

test("cancelling the lead cancels its slow child", async () => {
  const ctx = await setup();
  try {
    const reply = await ctx.call("tasks.start", {
      projectId: ctx.projectId,
      agentId: "claude",
      prompt: delegateSteps([
        {
          tool: "delegate_task",
          args: { agent: "codex", task: "slow work", access: "read" },
        },
        { hold: true },
      ]),
      access: "read",
      mayDelegate: true,
    });
    const leadId = reply.result.id as string;
    const child = await poll(async () => {
      const rows = (await ctx.ok("runs.list")) as Reply[];
      return rows.find((r) => r.parent_run_id === leadId);
    });
    await ctx.ok("runs.cancel", { runId: leadId });
    const done = await waitRun(ctx, child.id);
    assert.equal(done.status, "CANCELLED");
  } finally {
    await cleanup(ctx);
  }
});

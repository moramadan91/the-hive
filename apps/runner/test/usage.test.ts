import assert from "node:assert/strict";
import { chmodSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";
import { antigravity } from "@the-hive/antigravity";
import { claude } from "@the-hive/claude-code";
import { codex } from "@the-hive/codex-cli";
import { muse } from "@the-hive/muse-code";
import type { AgentLimits, CliAdapter } from "@the-hive/api-contracts";
import type { Connections } from "../src/connections.ts";
import { Usage } from "../src/usage.ts";
import { rmTemp, temp } from "./helpers.ts";

function wrapper(script: string): string {
  return process.platform === "win32"
    ? `@"${process.execPath}" "${script}" %*\r\n`
    : `#!/bin/sh\nexec "${process.execPath}" "${script}" "$@"\n`;
}

function writeBin(dir: string, name: string, script: string): string {
  const bin = join(dir, process.platform === "win32" ? `${name}.cmd` : name);
  writeFileSync(bin, wrapper(script));
  if (process.platform !== "win32") chmodSync(bin, 0o755);
  return bin;
}

const hang: CliAdapter = {
  ...muse,
  id: "hang",
  limits: {
    args: ["hang"],
    stdin: "",
    source: "hang",
    parse: () => null,
  },
};

type Setup = {
  db: DatabaseSync;
  dir: string;
  usage: Usage;
  calls(): number;
};

function setup(
  agents: { id: string; name: string; state: string }[],
  timeoutMs = 5000,
): Setup {
  const dir = temp("the-hive-usage-");
  const countFile = join(dir, "calls.txt");
  const script = join(dir, "fake.mjs");
  writeFileSync(
    script,
    `
import fs from "node:fs";
const a = process.argv.slice(2);
if (a[0] === "hang") { setInterval(() => {}, 1000); await new Promise(() => {}); }
if (a[0] === "app-server") {
  fs.appendFileSync(${JSON.stringify(countFile)}, "x\\n");
  let buf = "", answered = false;
  process.stdin.on("data", (c) => {
    buf += c;
    if (!answered && buf.includes("account/rateLimits/read")) {
      answered = true;
      console.log(JSON.stringify({ id: 2, result: { rateLimits: {
        primary: { usedPercent: 42, windowDurationMins: 300, resetsAt: 1800485509 },
        secondary: null, planType: "go" } } }));
    }
  });
  setInterval(() => {}, 1000);
}
if (a[0] === "usage") {
  console.log(JSON.stringify({ schemaVersion: 1, allowance: {
    tier: "Muse Code Everyday Usage",
    window: { usedPercent: 0, resetsAtMs: 1798042499000 },
    weekly: { usedPercent: 22, resetsAtMs: 1798416000000 },
    asOfMs: 1798030386741 } }, null, 2));
}
`,
  );
  const paths: Record<string, string> = {
    codex: writeBin(dir, "codex", script),
    muse: writeBin(dir, "muse", script),
    claude: writeBin(dir, "claude", script),
    hang: writeBin(dir, "hang", script),
    agy: writeBin(dir, "agy", script),
  };
  const adapters = new Map<string, CliAdapter>([
    [codex.id, codex],
    [claude.id, claude],
    [muse.id, muse],
    [antigravity.id, antigravity],
    [hang.id, hang],
  ]);
  const connections = {
    adapters,
    invocation: async (id: string) => ({
      adapter: adapters.get(id)!,
      path: paths[id]!,
    }),
    list: async () => agents,
  } as unknown as Pick<Connections, "adapters" | "invocation" | "list">;
  const db = new DatabaseSync(":memory:");
  db.exec(
    "CREATE TABLE agent_limits(agent_id TEXT PRIMARY KEY,limits_json TEXT NOT NULL,checked_at TEXT NOT NULL);" +
      "CREATE TABLE runs(agent_id TEXT,created_at TEXT,input_tokens INTEGER,output_tokens INTEGER);",
  );
  const usage = new Usage({
    db,
    connections,
    env: async () => ({ PATH: process.env.PATH ?? "" }),
    timeoutMs,
  });
  return {
    db,
    dir,
    usage,
    calls: () => {
      try {
        return readFileSync(countFile, "utf8").split("\n").filter(Boolean)
          .length;
      } catch {
        return 0;
      }
    },
  };
}

function cleanup(s: Setup): void {
  s.db.close();
  rmTemp(s.dir);
}

const limits = (used: number, resets_at: string | null): AgentLimits => ({
  plan: null,
  windows: [{ minutes: null, label: null, used_percent: used, resets_at }],
});

test("exhausted follows the reset time, or the check time", async (t) => {
  const s = setup([]);
  t.after(() => cleanup(s));
  const future = new Date(Date.now() + 3600000).toISOString();
  const past = new Date(Date.now() - 1000).toISOString();
  const ago = (ms: number) => new Date(Date.now() - ms).toISOString();
  const setChecked = (id: string, at: string) =>
    s.db
      .prepare("UPDATE agent_limits SET checked_at=? WHERE agent_id=?")
      .run(at, id);

  assert.equal(s.usage.exhausted("codex"), false);
  s.usage.save("codex", limits(100, future));
  assert.equal(s.usage.exhausted("codex"), true);
  s.usage.save("codex", limits(100, past));
  assert.equal(s.usage.exhausted("codex"), false);
  s.usage.save("codex", limits(99, future));
  assert.equal(s.usage.exhausted("codex"), false);
  s.usage.save("codex", limits(150, null));
  assert.equal(s.usage.exhausted("codex"), true);
  const stored = JSON.parse(
    (
      s.db
        .prepare("SELECT limits_json FROM agent_limits WHERE agent_id='codex'")
        .get() as { limits_json: string }
    ).limits_json,
  ) as AgentLimits;
  assert.equal(stored.windows[0]!.used_percent, 100);
  setChecked("codex", ago(2 * 3600000));
  assert.equal(s.usage.exhausted("codex"), false);
});

test("counted tasks and tokens in the three windows", async (t) => {
  const s = setup([{ id: "codex", name: "Codex CLI", state: "connected" }]);
  t.after(() => cleanup(s));
  // Codex cannot be asked here within the test's own DB state, so seed a
  // fresh answer and read with refresh=false.
  const at = (daysAgo: number) =>
    new Date(Date.now() - daysAgo * 86400000).toISOString();
  const insert = s.db.prepare(
    "INSERT INTO runs(agent_id,created_at,input_tokens,output_tokens) VALUES(?,?,?,?)",
  );
  insert.run("codex", at(0), 10, 1);
  insert.run("codex", at(0), null, null);
  insert.run("codex", at(1), 5, 2);
  insert.run("codex", at(10), 7, 3);
  insert.run("codex", at(40), 100, 100);
  insert.run(null, at(0), 999, 999);
  insert.run("muse", at(0), 888, 888);
  s.usage.save("codex", limits(0, null));
  const [card] = await s.usage.list(false);
  assert.deepEqual(card!.counted, {
    today: { tasks: 2, input_tokens: 10, output_tokens: 1 },
    week: { tasks: 3, input_tokens: 15, output_tokens: 3 },
    month: { tasks: 4, input_tokens: 22, output_tokens: 6 },
  });
});

test("asks codex and muse once, shares parallel asks, keeps stdin open for codex", async (t) => {
  const s = setup([
    { id: "codex", name: "Codex CLI", state: "connected" },
    { id: "muse", name: "Muse Code", state: "connected" },
    { id: "claude", name: "Claude Code", state: "connected" },
    { id: "agy", name: "Antigravity", state: "not_connected" },
  ]);
  t.after(() => cleanup(s));
  const [first, second] = await Promise.all([
    s.usage.list(true),
    s.usage.list(true),
  ]);
  assert.equal(first.length, 3);
  assert.equal(s.calls(), 1);
  const byId = new Map(first.map((c) => [c.agent_id, c]));
  assert.deepEqual(byId.get("codex")!.limits, {
    plan: "Go",
    windows: [
      {
        minutes: 300,
        label: null,
        used_percent: 42,
        resets_at: new Date(1800485509 * 1000).toISOString(),
      },
    ],
  });
  assert.equal(byId.get("codex")!.source, "codex app-server");
  assert.equal(byId.get("codex")!.can_read, true);
  assert.equal(byId.get("codex")!.error, false);
  assert.ok(byId.get("codex")!.checked_at);
  assert.deepEqual(
    second.find((c) => c.agent_id === "codex")!.limits,
    byId.get("codex")!.limits,
  );
  const museCard = byId.get("muse")!;
  assert.equal(museCard.limits!.plan, "Muse Code Everyday Usage");
  assert.equal(museCard.limits!.windows[0]!.label, "Current window");
  assert.equal(museCard.limits!.windows[1]!.minutes, 10080);
  assert.equal(museCard.source, "muse usage");
  const claudeCard = byId.get("claude")!;
  assert.equal(claudeCard.can_read, false);
  assert.equal(claudeCard.limits, null);
  assert.equal(claudeCard.source, null);
  await s.usage.list(true);
  await s.usage.list(false);
  assert.equal(s.calls(), 1);
});

test("claude limits saved during a task are shown with their source", async (t) => {
  const s = setup([{ id: "claude", name: "Claude Code", state: "connected" }]);
  t.after(() => cleanup(s));
  const [before] = await s.usage.list(false);
  assert.equal(before!.source, null);
  s.usage.save("claude", {
    plan: null,
    windows: [
      {
        minutes: 300,
        label: null,
        used_percent: 55,
        resets_at: new Date(Date.now() + 3600000).toISOString(),
      },
    ],
  });
  const [card] = await s.usage.list(false);
  assert.equal(card!.source, "Claude Code, during a task");
  assert.equal(card!.can_read, false);
  assert.equal(card!.error, false);
  assert.equal(card!.limits!.windows[0]!.used_percent, 55);
  assert.equal(s.usage.exhausted("claude"), false);
});

test("a program that never answers gives an error card, not a throw", async (t) => {
  const s = setup([{ id: "hang", name: "Hang", state: "connected" }], 250);
  t.after(() => cleanup(s));
  const started = Date.now();
  const [card] = await s.usage.list(true);
  assert.ok(Date.now() - started < 5000);
  assert.equal(card!.error, true);
  assert.equal(card!.limits, null);
  assert.equal(card!.can_read, true);
  assert.equal(card!.source, "hang");
});

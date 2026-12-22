import { mockIPC } from "@tauri-apps/api/mocks";
import type { Project } from "./types";
import type { Run, Worktree, TerminalInfo } from "./api";
// The tour on the website starts with an empty window.
const empty = location.pathname.endsWith("tour.html");
let projects: Project[] = [
  {
    id: "hive",
    name: "The Hive",
    root_path: "/Users/sara/The Hive",
    default_branch: "main",
    remote_enabled: 0,
    git: true,
  },
  {
    id: "notes",
    name: "Field Notes",
    root_path: "/Users/sara/Field Notes",
    default_branch: "",
    remote_enabled: 0,
    git: false,
  },
];
if (empty) projects = [];
let runs: Run[] = [
  {
    id: "r1",
    project_id: "hive",
    worktree_id: "w1",
    command: "npm test",
    command_redacted: false,
    cwd: "/Users/sara/.the-hive/worktrees/r1",
    status: "RUNNING",
    reason: null,
    exit_code: null,
    created_at: new Date(Date.now() - 90000).toISOString(),
    started_at: new Date(Date.now() - 85000).toISOString(),
    ended_at: null,
    log_size: 88,
    log_truncated: false,
  },
  {
    id: "r2",
    project_id: "hive",
    worktree_id: null,
    command: "npm run lint",
    command_redacted: false,
    cwd: "/Users/sara/The Hive",
    status: "COMPLETED",
    reason: null,
    exit_code: 0,
    created_at: new Date(Date.now() - 3600000).toISOString(),
    started_at: new Date(Date.now() - 3500000).toISOString(),
    ended_at: new Date(Date.now() - 3400000).toISOString(),
    log_size: 40,
    log_truncated: false,
  },
  {
    id: "r3",
    project_id: "hive",
    worktree_id: null,
    command: "npm run build",
    command_redacted: false,
    cwd: "/Users/sara/The Hive",
    status: "FAILED",
    reason: "spawn_failed",
    exit_code: 1,
    created_at: new Date(Date.now() - 7200000).toISOString(),
    started_at: new Date(Date.now() - 7100000).toISOString(),
    ended_at: new Date(Date.now() - 7000000).toISOString(),
    log_size: 62,
    log_truncated: false,
  },
];
if (empty) runs = [];
let terms: TerminalInfo[] = [];
const terminalOutput: Record<string, string> = {};
const typed: Record<string, string> = {};
const answers: Record<string, string> = {
  "git status":
    "On branch main\r\nChanges not staged for commit:\r\n\t\x1b[31mmodified:   src/App.tsx\x1b[0m\r\n",
};
const prompt = "\x1b[34mstorefront\x1b[0m $ ";
const testLog = [
  "> storefront@1.4.0 test",
  "PASS src/cart.test.ts",
  "PASS src/checkout.test.ts",
  "PASS src/App.test.tsx",
  "Tests: 24 passed, 24 total",
];
const age = (r: Run) => Date.now() - Date.parse(r.started_at!);
/** A line every 700 ms, as if the command were running. */
const logOf = (r: Run) =>
  testLog
    .slice(0, r.ended_at ? undefined : Math.floor(age(r) / 700))
    .map((line) => line + "\n")
    .join("");
const trees: Worktree[] = [
  {
    id: "w1",
    project_id: "hive",
    run_id: "r1",
    path: "/Users/sara/.the-hive/worktrees/r1",
    branch: "the-hive/r1",
    base_commit: "0123456789abcdef",
    created_at: new Date().toISOString(),
  },
];
const changes = [
  { path: "src/App.tsx", old_path: null, change: "modified" },
  { path: "src/new.ts", old_path: null, change: "added" },
  { path: "README.md", old_path: null, change: "untracked" },
];
const diff =
  "diff --git a/src/App.tsx b/src/App.tsx\n@@ -1,3 +1,4 @@\n import React from 'react';\n+import { ProjectPanel } from './ProjectPanel';\n-const title = 'Old';\n+const title = 'The Hive';\n";
Object.assign(globalThis, { isTauri: true });
const out = { email: null, name: null, device: null, error: null };
let account: Record<string, unknown> = { ...out, state: "signed_out" };
mockIPC(async (cmd, payload) => {
  if (cmd.startsWith("account_")) {
    if (cmd === "account_sign_in" || cmd === "account_google")
      account = {
        state: "signed_in",
        email: "you@example.com",
        name: "Your account",
        device: "This device",
      };
    if (cmd === "account_sign_out" || cmd === "account_cancel")
      account = { ...out, state: "signed_out" };
    return account;
  }
  if (cmd === "projects_list") return projects;
  if (cmd === "projects_add") {
    const path = (payload as { path: string }).path;
    projects = [
      ...projects,
      {
        id: path,
        name: path.split(/[\\/]/).pop() || path,
        root_path: path,
        default_branch: "main",
        remote_enabled: 0,
        git: true,
      },
    ];
    return projects.at(-1);
  }
  if (cmd === "projects_remove") return;
  if (cmd === "pick_folder") return "/Users/sara/New Project";
  if (cmd === "runner_status")
    return {
      state: "running",
      version: "preview",
      data_location: "Browser preview, nothing is saved",
    };
  if (cmd === "update_status")
    return {
      state: "idle",
      current: "0.0.4",
      version: null,
      progress: null,
      checked_at: Date.now(),
      auto: true,
      error: null,
    };
  if (cmd === "update_check" || cmd === "update_install") return;
  if (cmd === "update_set_auto")
    return {
      state: "idle",
      current: "0.0.4",
      version: null,
      progress: null,
      checked_at: Date.now(),
      auto: (payload as { enabled: boolean }).enabled,
      error: null,
    };
  if (cmd !== "runner_request") return;
  const { method, fields } = payload as {
    method: string;
    fields: Record<string, unknown>;
  };
  if (method === "terminal.list") return [...terms];
  if (method === "terminal.open") {
    const t = {
      id: `t${Date.now()}`,
      project_id: String(fields.projectId),
      worktree_id: null,
      title: "Shell",
      cwd: "/Users/sara/storefront",
      exited: false,
      exit_code: null,
    };
    terms.push(t);
    terminalOutput[t.id] = prompt;
    return t;
  }
  if (method === "terminal.read") {
    const t = terms.find((x) => x.id === fields.terminalId);
    const after = Number(fields.after) || 0;
    const read = () => terminalOutput[String(fields.terminalId)] || "";
    // The runner waits for output too. Without this the page reads in a spin.
    for (let i = 0; i < 40 && read().length <= after; i++)
      await new Promise((done) => setTimeout(done, 50));
    const output = read();
    return {
      data: output.slice(after),
      next: output.length,
      truncated: false,
      exited: t?.exited || false,
      exit_code: t?.exit_code ?? null,
    };
  }
  if (method === "terminal.write") {
    const id = String(fields.terminalId),
      data = String(fields.data);
    for (const key of data) {
      if (key === "\r") {
        const answer = answers[typed[id] ?? ""] ?? "";
        terminalOutput[id] += `\r\n${answer}${prompt}`;
        typed[id] = "";
      } else {
        typed[id] = (typed[id] ?? "") + key;
        terminalOutput[id] += key;
      }
    }
    return { ok: true };
  }
  if (method === "terminal.close")
    terms = terms.filter((x) => x.id !== fields.terminalId);
  if (method === "terminal.resize" || method === "terminal.close")
    return { ok: true };
  if (method === "runs.list") {
    for (const r of runs) {
      if (r.status === "RUNNING" && r.id !== "r1" && age(r) > 4200)
        Object.assign(r, {
          status: "COMPLETED",
          exit_code: 0,
          ended_at: new Date().toISOString(),
        });
      r.log_size = logOf(r).length;
    }
    return runs;
  }
  if (method === "runs.start") {
    const id = `r${Date.now()}`;
    if (fields.isolated)
      trees.unshift({
        id: `w${id}`,
        project_id: String(fields.projectId),
        run_id: id,
        path: `/Users/sara/.the-hive/worktrees/${id}`,
        branch: `the-hive/${id.slice(-8)}`,
        base_commit: "0123456789abcdef",
        created_at: new Date().toISOString(),
      });
    const r: Run = {
      id,
      project_id: String(fields.projectId),
      worktree_id: fields.isolated ? `w${id}` : null,
      command: String(fields.command),
      command_redacted: false,
      cwd: "/Users/sara/storefront",
      status: "RUNNING",
      reason: null,
      exit_code: null,
      created_at: new Date().toISOString(),
      started_at: new Date().toISOString(),
      ended_at: null,
      log_size: 0,
      log_truncated: false,
    };
    runs.unshift(r);
    return r;
  }
  if (method === "runs.log") {
    const run = runs.find((x) => x.id === fields.runId);
    const text = run ? logOf(run) : "";
    return {
      data: text.slice(Number(fields.after) || 0),
      next: text.length,
      size: text.length,
    };
  }
  if (method === "runs.cancel") {
    const r = runs.find((x) => x.id === fields.runId);
    if (r) r.status = "CANCELLED";
    return r;
  }
  if (method === "runs.remove") {
    runs = runs.filter((x) => x.id !== fields.runId);
    return { removed: true };
  }
  if (method === "worktrees.list") return trees;
  if (method === "git.status")
    return {
      branch: fields.worktreeId ? "the-hive/r1" : "main",
      head: "012345",
      base: "012345",
      files: changes,
      truncated: false,
    };
  if (method === "git.diff")
    return { text: diff, truncated: false, binary: false };
  if (method === "worktrees.remove")
    return fields.discard
      ? { removed: true }
      : Promise.reject({
          code: "WORKTREE_HAS_WORK",
          message: "This worktree has changes.",
        });
  if (method === "agents.list")
    return [
      {
        id: "claude",
        name: "Claude Code",
        installed: true,
        path: "/opt/homebrew/bin/claude",
        version: "2.1.2",
        problem: null,
      },
      {
        id: "codex",
        name: "Codex CLI",
        installed: true,
        path: "/opt/homebrew/bin/codex",
        version: "0.171.0",
        problem: null,
      },
      {
        id: "opencode",
        name: "OpenCode",
        installed: false,
        path: null,
        version: null,
        problem: null,
      },
    ];
  if (method === "settings.get")
    return {
      retention_days: 30,
      parallel_runs: 2,
      time_limit_min: 60,
      silence_limit_min: 10,
    };
  if (method === "settings.set")
    return {
      retention_days: 30,
      parallel_runs: 2,
      time_limit_min: 60,
      silence_limit_min: 10,
    };
  return {};
});
await import("./main");

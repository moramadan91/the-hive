import { createServer, connect, type Server, type Socket } from "node:net";
import { randomBytes, randomUUID, timingSafeEqual } from "node:crypto";
import {
  chmodSync,
  lstatSync,
  mkdirSync,
  realpathSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { homedir, hostname } from "node:os";
import { delimiter, isAbsolute, join, parse, resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { openDatabase } from "@the-hive/database";
import { PROTOCOL_VERSION } from "@the-hive/api-contracts";
import { RequestSchema, type Request } from "./protocol.ts";
import { createAccount, keychainStore } from "./account.ts";
import {
  buildPath,
  findExecutable,
  listAgents,
  type AgentInfo,
} from "./agents.ts";
import { Terminals } from "./terminals.ts";
import { Runs } from "./runs.ts";
import { Connections } from "./connections.ts";
import { createRemote } from "./remote.ts";
import { changesText, gitFor, gitView, removeWorktree } from "./workspaces.ts";
import { getSettings, setSettings } from "./settings.ts";
import { buildEnv } from "@the-hive/terminal";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import type { Git } from "./common.ts";
import { fail } from "./common.ts";
import { redact } from "@the-hive/security";
import { RunTokens } from "./mcp.ts";
import { Plans } from "./plans.ts";
import { Usage } from "./usage.ts";
import { antigravityPictures } from "./images.ts";
import { LIBRARY, Renders } from "./renders.ts";
import { SiteChecks } from "./site-check.ts";
import { SearchConsole } from "./search-console.ts";
import { GoogleAds } from "./google-ads.ts";
import { Skills } from "./skills.ts";
import { fileURLToPath } from "node:url";
import { dirname } from "node:path";
import { existsSync } from "node:fs";

const VERSION = "0.0.0";
const MAX_FRAME = 1024 * 1024;
const args = process.argv.slice(2);
if (args.includes("--self-test")) {
  const { runSelfTest } = await import("./self-test.ts");
  process.exit(await runSelfTest());
}
function option(name: string): string | undefined {
  const i = args.indexOf(name);
  return i < 0 ? undefined : args[i + 1];
}
function defaultDir(): string {
  if (process.platform === "darwin")
    return join(homedir(), "Library", "Application Support", "The Hive");
  if (process.platform === "win32")
    return join(
      process.env.LOCALAPPDATA ?? join(homedir(), "AppData", "Local"),
      "The Hive Data",
    ); // Keep user data outside the NSIS install directory.
  return join(
    process.env.XDG_DATA_HOME ?? join(homedir(), ".local", "share"),
    "The Hive",
  );
}
const helloTimeoutRaw = Number(option("--hello-timeout-ms") ?? "5000");
const helloTimeoutMs =
  Number.isFinite(helloTimeoutRaw) && helloTimeoutRaw > 0
    ? Math.floor(helloTimeoutRaw)
    : 5000;
const dataDir = resolve(option("--data-dir") ?? defaultDir());
const socketPath =
  option("--socket") ??
  (process.platform === "win32"
    ? `\\\\.\\pipe\\the-hive-runner-${process.env.USERNAME ?? "user"}`
    : join(dataDir, "runner.sock"));
if (process.platform !== "win32" && Buffer.byteLength(socketPath) >= 104) {
  console.error("Socket path must be shorter than 104 bytes on macOS and Unix");
  process.exit(2);
}
mkdirSync(dataDir, { recursive: true, mode: 0o700 });
if (process.platform !== "win32") chmodSync(dataDir, 0o700);
const token = randomBytes(32);
const tokenPath = join(dataDir, "runner.token");
// Holding a SQLite write lock serializes startup and is released by the OS on crash.
const startupLock = new DatabaseSync(join(dataDir, "runner.lock.sqlite"));
try {
  startupLock.exec("PRAGMA busy_timeout=0; BEGIN EXCLUSIVE");
} catch {
  startupLock.close();
  console.error("Another Hive runner instance is already running");
  process.exit(3);
}
if (process.platform !== "win32") {
  const active = await new Promise<"active" | "stale" | "error">(
    (resolveActive) => {
      const probe = connect(socketPath);
      probe.once("connect", () => {
        probe.destroy();
        resolveActive("active");
      });
      probe.once("error", (error: NodeJS.ErrnoException) =>
        resolveActive(
          error.code === "ECONNREFUSED" || error.code === "ENOENT"
            ? "stale"
            : "error",
        ),
      );
    },
  );
  if (active === "active") {
    console.error("Another Hive runner instance is already running");
    process.exit(3);
  }
  if (active === "error") {
    console.error("Unable to check the existing runner socket safely");
    process.exit(1);
  }
  if (active === "stale") {
    try {
      if (!lstatSync(socketPath).isSocket()) {
        console.error("Socket path exists and is not a socket");
        process.exit(1);
      }
      rmSync(socketPath);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    }
  }
}
const db = openDatabase(join(dataDir, "the-hive.sqlite"));
const account = createAccount({
  store: keychainStore(dataDir),
  deviceName:
    hostname()
      .replace(/\.(local|lan)$/i, "")
      .slice(0, 80) || "This computer",
  platform: process.platform === "win32" ? "windows" : "macos",
});
const search = new SearchConsole({
  store: keychainStore<{ refresh_token: string }>(dataDir, "search-console"),
});
const ads = new GoogleAds({
  store: keychainStore<{ refresh_token: string }>(dataDir, "google-ads"),
});
const started = Date.now();
const agentPath = option("--agent-path");
const userPath = buildPath().then((path) =>
  agentPath ? `${resolve(agentPath)}${delimiter}${path}` : path,
);
const terminals = new Terminals();
const agentCache: { value: AgentInfo[] | null } = { value: null };
const buildEnvironment = async () => buildEnv(process.env, await userPath);
const connections = new Connections({
  db,
  getAgents: async (rescan) =>
    listAgents(
      await userPath,
      process.env,
      (
        db.prepare("SELECT root_path FROM projects").all() as Array<{
          root_path: string;
        }>
      ).map((x) => x.root_path),
      (
        db.prepare("SELECT path FROM worktrees").all() as Array<{
          path: string;
        }>
      ).map((x) => x.path),
      rescan,
      agentCache,
    ),
  env: buildEnvironment,
  terminals,
});
const runTokens = new RunTokens(dataDir);
runTokens.clear();
const bundledMcp = join(dirname(fileURLToPath(import.meta.url)), "mcp.mjs");
const serverFile = existsSync(bundledMcp)
  ? bundledMcp
  : resolve(
      dirname(fileURLToPath(import.meta.url)),
      "../../../packages/mcp/src/main.ts",
    );
let gitCache: { path: string; promise: Promise<Git | null> } | undefined;
const getGit = async (): Promise<Git | null> => {
  const path = await userPath;
  if (gitCache?.path === path) return gitCache.promise;
  const promise = (async () => {
    const executable = findExecutable(
      process.platform === "win32" ? "git.exe" : "git",
      path,
      (
        db.prepare("SELECT root_path FROM projects").all() as Array<{
          root_path: string;
        }>
      ).map((x) => x.root_path),
      (
        db.prepare("SELECT path FROM worktrees").all() as Array<{
          path: string;
        }>
      ).map((x) => x.path),
    );
    if (!executable) return null;
    if (process.platform === "darwin" && executable === "/usr/bin/git") {
      try {
        await promisify(execFile)("/usr/bin/xcode-select", ["-p"]);
      } catch {
        return null;
      }
    }
    return gitFor(executable, await buildEnvironment());
  })();
  gitCache = { path, promise };
  return promise;
};
const worktreeRoot = join(
  option("--data-dir") ? dataDir : homedir(),
  option("--data-dir") ? "worktrees" : ".the-hive/worktrees",
);
const usage = new Usage({ db, connections, env: buildEnvironment });
const runs = new Runs({
  db,
  dataDir,
  worktreeRoot,
  env: buildEnvironment,
  git: getGit,
  connections,
  delegation: {
    config: (runId) => runTokens.config(runId, socketPath, serverFile),
    release: (runId) => runTokens.revoke(runId),
  },
  onLimits: (agentId, limits) => usage.save(agentId, limits),
});
const plans = new Plans({
  db,
  runs,
  connections,
  usage,
  git: getGit,
  worktreeRoot,
});
plans.recover();
const renders = new Renders({
  db,
  dataDir,
  outputRoot: option("--data-dir")
    ? join(dataDir, "output")
    : join(
        homedir(),
        process.platform === "darwin" ? "Movies" : "Videos",
        "The Hive",
      ),
  runs,
  connections,
  pictures: option("--pictures-dir") ?? antigravityPictures(),
  path: () => userPath,
  env: buildEnvironment,
});
const checks = new SiteChecks(db);
const skills = new Skills(db);
const remote = createRemote({ db, account, runs, renders, connections });
let server: Server;
let shuttingDown = false;
let ready = false;
const sockets = new Set<Socket>();
let active = 0;
let finalizeWhenIdle: (() => void) | undefined;
let finished = false;
let ownsSocket = false;
let shutdownPromise: Promise<void> | undefined;

function finish(): void {
  if (finished) return;
  if (active) {
    finalizeWhenIdle = finish;
    return;
  }
  finished = true;
  db.close();
  if (ownsSocket && process.platform !== "win32")
    rmSync(socketPath, { force: true });
  rmSync(tokenPath, { force: true });
  try {
    startupLock.exec("ROLLBACK");
  } catch {}
  startupLock.close();
  process.exit(0);
}
async function shutdown(): Promise<void> {
  if (shutdownPromise) return shutdownPromise;
  shuttingDown = true;
  shutdownPromise = (async () => {
    checks.shutdown();
    await Promise.race([
      Promise.allSettled([
        runs.shutdown(),
        connections.shutdown(),
        renders.shutdown(),
        terminals.closeAll(),
      ]),
      new Promise<void>((resolveTurn) => setTimeout(resolveTurn, 6400)),
    ]);
    remote.close();
    account.close();
    search.close();
    ads.close();
    server.close(() => finish());
    for (const socket of sockets) socket.end();
    setTimeout(() => {
      for (const socket of sockets) socket.destroy();
    }, 1000);
  })();
  return shutdownPromise;
}
if (args.includes("--parent-stdin")) {
  process.stdin.resume();
  process.stdin.once("end", shutdown);
}
function send(socket: Socket, value: unknown): void {
  if (socket.destroyed) return;
  let frame = `${JSON.stringify(value)}\n`;
  if (Buffer.byteLength(frame) > MAX_FRAME) {
    const id =
      typeof value === "object" && value !== null && "id" in value
        ? value.id
        : null;
    frame = `${JSON.stringify({ id, error: errorMessage("REPLY_TOO_LARGE", "Reply exceeds the 1 MiB frame limit") })}\n`;
  }
  socket.write(frame);
}
function errorMessage(
  code: string,
  message: string,
): { code: string; message: string } {
  return { code, message };
}
async function handle(socket: Socket, request: Request): Promise<unknown> {
  if (request.method === "mcp.agents") {
    const leadId = (socket as Socket & { runId?: string }).runId;
    if (!leadId) throw fail("FORBIDDEN", "Run token required");
    return (await connections.list(false))
      .filter(
        (a) => a.state === "connected" && a.id !== runs.get(leadId)?.agent_id,
      )
      .map((a) => ({ id: a.id, name: a.name }));
  }
  if (request.method === "mcp.delegate") {
    const leadId = (socket as Socket & { runId?: string }).runId;
    if (!leadId) throw fail("FORBIDDEN", "Run token required");
    return runs.delegate(leadId, request);
  }
  if (request.method === "mcp.result") {
    const leadId = (socket as Socket & { runId?: string }).runId;
    if (!leadId) throw fail("FORBIDDEN", "Run token required");
    const row = await runs.result(
      leadId,
      request.task_id,
      request.wait_seconds,
    );
    let files: unknown[] = [],
      diff = "",
      truncated = false;
    if (row.ended_at && row.access === "edit" && row.worktree_id) {
      const worktree = db
        .prepare("SELECT path,base_commit FROM worktrees WHERE id=?")
        .get(row.worktree_id) as
        { path: string; base_commit: string } | undefined;
      const git = await getGit();
      if (worktree && git) {
        ({ files, diff, truncated } = await changesText(git, worktree, 60000));
      }
    }
    return {
      status: row.status,
      summary: row.summary,
      failure: row.failure,
      files,
      diff,
      truncated,
    };
  }
  if (request.method === "hello")
    return { version: VERSION, pid: process.pid, protocol: PROTOCOL_VERSION };
  if (request.method === "ping") return { pong: true };
  if (request.method === "status")
    return {
      version: VERSION,
      pid: process.pid,
      uptime: Math.floor((Date.now() - started) / 1000),
      protocol: PROTOCOL_VERSION,
    };
  if (request.method === "projects.list")
    return Promise.all(
      (
        db
          .prepare(
            "SELECT id,name,root_path,default_branch,remote_enabled FROM projects WHERE id<>? ORDER BY name",
          )
          .all(LIBRARY) as Array<{
          id: string;
          name: string;
          root_path: string;
          default_branch: string;
          remote_enabled: number;
        }>
      ).map(async (p) => ({
        ...p,
        git: await (async () => {
          const g = await getGit();
          if (!g) return false;
          try {
            return !!(await g.root(p.root_path));
          } catch {
            return false;
          }
        })(),
      })),
    );
  if (request.method === "projects.add") {
    if (!isAbsolute(request.path))
      throw Object.assign(new Error("Project path must be absolute"), {
        code: "INVALID_PATH",
      });
    let path: string;
    try {
      path = realpathSync.native(request.path);
    } catch {
      throw Object.assign(
        new Error("Project directory does not exist or cannot be accessed"),
        { code: "INVALID_PATH" },
      );
    }
    // Native realpaths preserve Windows casing and expand 8.3 aliases.
    const root = parse(path).root;
    const home = realpathSync.native(homedir());
    let dataReal = dataDir;
    try {
      dataReal = realpathSync.native(dataDir);
    } catch {
      dataReal = resolve(dataDir);
    }
    const sep = process.platform === "win32" ? "\\" : "/";
    const isAncestorOf = (ancestor: string, target: string) =>
      target.startsWith(ancestor + sep);
    if (
      path === root ||
      path === home ||
      isAncestorOf(path, home) ||
      path === dataReal ||
      isAncestorOf(path, dataReal) ||
      isAncestorOf(dataReal, path)
    )
      throw Object.assign(
        new Error(
          "Filesystem root, home directory and its ancestors, and the runner data directory cannot be projects",
        ),
        { code: "INVALID_PATH" },
      );
    if (!statSync(path).isDirectory())
      throw Object.assign(new Error("Project path must be a directory"), {
        code: "INVALID_PATH",
      });
    if (db.prepare("SELECT 1 FROM projects WHERE root_path=?").get(path))
      throw Object.assign(new Error("Project is already registered"), {
        code: "DUPLICATE_PROJECT",
      });
    const id = randomUUID();
    const name = path.slice(
      path.lastIndexOf(process.platform === "win32" ? "\\" : "/") + 1,
    );
    const git = await getGit();
    const repo = git ? await git.root(path) : null;
    const branch = repo && git ? await git.branch(path) : null;
    db.prepare(
      "INSERT INTO projects(id,name,root_path,default_branch) VALUES(?,?,?,?)",
    ).run(id, name, path, branch ?? "main");
    return {
      id,
      name,
      root_path: path,
      default_branch: branch ?? "main",
      remote_enabled: 0,
    };
  }
  if (request.method === "projects.remove") {
    if (runs.hasActive({ projectId: request.projectId }))
      throw Object.assign(new Error("A run is active for this project"), {
        code: "PROJECT_IN_USE",
      });
    if (terminals.hasProject(request.projectId))
      throw Object.assign(new Error("A terminal is open for this project"), {
        code: "PROJECT_IN_USE",
      });
    if (
      db
        .prepare("SELECT 1 FROM worktrees WHERE project_id=?")
        .get(request.projectId)
    )
      throw Object.assign(
        new Error("A copy still exists; delete it in Git and Diff first"),
        { code: "PROJECT_IN_USE" },
      );
    runs.removeProject(request.projectId);
    return {
      removed:
        db.prepare("DELETE FROM projects WHERE id=?").run(request.projectId)
          .changes === 1,
    };
  }
  if (request.method === "terminal.list") return terminals.list();
  if (request.method === "terminal.open") {
    const p = db
      .prepare("SELECT root_path FROM projects WHERE id=?")
      .get(request.projectId) as { root_path: string } | undefined;
    if (!p)
      throw Object.assign(new Error("Project not found"), {
        code: "NOT_FOUND",
      });
    let cwd = p.root_path;
    if (request.worktreeId) {
      const w = db
        .prepare("SELECT path,project_id FROM worktrees WHERE id=?")
        .get(request.worktreeId) as
        { path: string; project_id: string } | undefined;
      if (!w || w.project_id !== request.projectId)
        throw Object.assign(new Error("Worktree not found"), {
          code: "NOT_FOUND",
        });
      cwd = w.path;
    }
    return terminals.open(
      request.projectId,
      request.worktreeId,
      cwd,
      await buildEnvironment(),
      request.cols,
      request.rows,
      (
        db
          .prepare("SELECT name FROM projects WHERE id=?")
          .get(request.projectId) as { name: string }
      ).name,
    );
  }
  if (request.method === "terminal.read")
    return terminals
      .get(request.terminalId)
      .read(request.after, request.waitMs);
  if (request.method === "terminal.write") {
    terminals.get(request.terminalId).write(request.data);
    return { ok: true };
  }
  if (request.method === "terminal.resize") {
    terminals.get(request.terminalId).resize(request.cols, request.rows);
    return { ok: true };
  }
  if (request.method === "terminal.close")
    return terminals.close(request.terminalId);
  if (request.method === "runs.start")
    return runs.start(request.projectId, request.command, request.isolated);
  if (request.method === "tasks.start") {
    await connections.checkChoice(
      request.agentId,
      request.model,
      request.effort,
    );
    return runs.startAgent({
      projectId: request.projectId,
      agentId: request.agentId,
      prompt: request.prompt,
      access: request.access,
      mayDelegate: request.mayDelegate,
      model: request.model,
      effort: request.effort,
    });
  }
  if (request.method === "checks.list") return checks.list();
  if (request.method === "checks.start") return checks.start(request.url);
  if (request.method === "checks.get") return checks.get(request.checkId);
  if (request.method === "checks.cancel") return checks.cancel(request.checkId);
  if (request.method === "checks.remove") return checks.remove(request.checkId);
  if (request.method === "search.status") return search.status();
  if (request.method === "search.connect") return search.connect();
  if (request.method === "search.cancel") return search.cancel();
  if (request.method === "search.disconnect")
    return search.disconnect((await ads.status()).state === "connected");
  if (request.method === "search.sites") return search.sites();
  if (request.method === "search.report")
    return search.report(request.site, request.days);
  if (request.method === "ads.status") return ads.status();
  if (request.method === "ads.connect") return ads.connect();
  if (request.method === "ads.cancel") return ads.cancel();
  if (request.method === "ads.disconnect")
    return ads.disconnect((await search.status()).state === "connected");
  if (request.method === "ads.accounts") return ads.accounts();
  if (request.method === "ads.report")
    return ads.report(request.account, request.days);
  if (request.method === "skills.list") return skills.list();
  if (request.method === "skills.read") return skills.read(request.skillId);
  if (request.method === "skills.find") return skills.find(request.link);
  if (request.method === "skills.preview")
    return skills.preview({
      repo: request.repo,
      commit: request.commit,
      path: request.path,
      license: request.license,
    });
  if (request.method === "skills.add") return skills.add(request.token);
  if (request.method === "skills.remove") return skills.remove(request.skillId);
  if (request.method === "skills.start") {
    if (!request.projectId && request.access === "edit")
      throw fail("INVALID_REQUEST", "Choose a project to change files in");
    await connections.checkChoice(
      request.agentId,
      request.model,
      request.effort,
    );
    const { name, text } = await skills.prompt({
      skillId: request.skillId,
      request: request.request,
      url: request.url,
      check: request.checkId ? checks.get(request.checkId) : null,
      search: request.search
        ? await search.report(request.search.site, request.search.days)
        : null,
      ads: request.ads
        ? await ads.report(request.ads.account, request.ads.days)
        : null,
      access: request.access,
    });
    return runs.startAgent({
      projectId: request.projectId ?? LIBRARY,
      agentId: request.agentId,
      prompt: request.request,
      access: request.access,
      mayDelegate: false,
      model: request.model,
      effort: request.effort,
      skill: { name, prompt: text },
    });
  }
  if (request.method === "skills.result") {
    const run = runs.get(request.runId);
    if (!run?.skill_name) throw fail("NOT_FOUND", "Run not found");
    return run;
  }
  if (request.method === "plans.list") return plans.list();
  if (request.method === "plans.create") {
    await connections.checkChoice(
      request.agentId,
      request.model,
      request.effort,
    );
    return plans.create(request);
  }
  if (request.method === "plans.approve")
    return plans.approve(request.planId, request.tasks);
  if (request.method === "plans.retry")
    return plans.retry(request.planId, request.key);
  if (request.method === "plans.skip")
    return plans.skip(request.planId, request.key);
  if (request.method === "plans.resume") return plans.resume(request.planId);
  if (request.method === "plans.cancel") return plans.cancel(request.planId);
  if (request.method === "plans.review") return plans.preview(request.planId);
  if (request.method === "plans.apply")
    return plans.apply(request.planId, request.branch, request.commit);
  if (request.method === "plans.remove") return plans.remove(request.planId);
  if (request.method === "usage.list") return usage.list(request.refresh);
  if (request.method === "renders.list") return renders.list(request.images);
  if (request.method === "renders.tools")
    return renders.tools(request.projectId);
  if (request.method === "renders.compositions")
    return renders.compositions(request.projectId, request.refresh);
  if (request.method === "renders.start")
    return renders.start(request.projectId, request.job);
  if (request.method === "renders.again")
    return renders.again(request.renderId);
  if (request.method === "renders.cancel")
    return renders.cancel(request.renderId);
  if (request.method === "renders.remove")
    return renders.remove(request.renderId);
  if (request.method === "renders.picture")
    return renders.picture(request.renderId);
  if (request.method === "renders.download")
    return renders.download(request.renderId, request.folder);
  if (request.method === "renders.file") return renders.file(request.renderId);
  if (request.method === "runs.list") return runs.list();
  if (request.method === "runs.log")
    return runs.log(request.runId, request.after);
  if (request.method === "runs.cancel") return runs.cancel(request.runId);
  if (request.method === "runs.remove") return runs.remove(request.runId);
  if (request.method === "settings.get") return getSettings(db);
  if (request.method === "settings.set") {
    const settings = setSettings(
      db,
      Object.fromEntries(
        Object.entries({
          retention_days: request.retention_days,
          parallel_runs: request.parallel_runs,
          time_limit_min: request.time_limit_min,
          silence_limit_min: request.silence_limit_min,
        }).filter(([, v]) => v !== undefined),
      ) as Partial<typeof import("./settings.ts").DEFAULT_SETTINGS>,
    );
    runs.settingsChanged();
    return settings;
  }
  if (request.method === "agents.list") return connections.list(request.rescan);
  if (request.method === "agents.check")
    return connections.check(request.agentId);
  if (request.method === "agents.sign_in")
    return connections.signIn(request.agentId, request.cols, request.rows);
  if (request.method === "agents.test")
    return connections.test(request.agentId);
  if (request.method === "agents.test_result")
    return connections.testResult(request.testId);
  if (request.method === "agents.connect")
    return connections.connect(request.agentId, request.acknowledged);
  if (request.method === "agents.disconnect")
    return connections.disconnect(request.agentId);
  if (request.method === "git.status" || request.method === "git.diff") {
    const git = await getGit();
    if (!git)
      throw Object.assign(new Error("Git was not found"), {
        code: "GIT_NOT_FOUND",
      });
    return gitView(
      db,
      git,
      request.projectId,
      request.worktreeId,
      request.method === "git.status" ? "status" : "diff",
      request.method === "git.diff" ? request.path : undefined,
    );
  }
  if (request.method === "worktrees.list")
    return db
      .prepare(
        "SELECT id,project_id,run_id,path,branch,base_commit,created_at FROM worktrees ORDER BY created_at DESC",
      )
      .all();
  if (request.method === "worktrees.remove") {
    const git = await getGit();
    if (!git)
      throw Object.assign(new Error("Git was not found"), {
        code: "GIT_NOT_FOUND",
      });
    return removeWorktree(
      db,
      git,
      request.worktreeId,
      request.discard,
      (id) => runs.hasActive({ worktreeId: id }) || plans.uses(id),
      (id) => terminals.hasWorktree(id),
    );
  }
  if (request.method === "remote.status") return remote.status();
  if (request.method === "remote.pair_start") return remote.pairStart();
  if (request.method === "remote.pair_answer")
    return remote.pairAnswer(request.accept);
  if (request.method === "remote.pair_cancel") return remote.pairCancel();
  if (request.method === "remote.remove_phone")
    return remote.removePhone(request.phoneId);
  if (request.method === "remote.set_policy")
    return remote.setPolicy(request.policy);
  if (request.method === "remote.set_project")
    return remote.setProject(request.projectId, request.enabled);
  if (request.method === "account.status") return account.status();
  if (request.method === "account.sign_in")
    return account.signIn(request.email, request.password);
  if (request.method === "account.google") return account.google();
  if (request.method === "account.cancel") return account.cancel();
  if (request.method === "account.sign_out") return account.signOut();
  if (request.method === "shutdown") {
    queueMicrotask(() => {
      void shutdown();
    });
    return { shuttingDown: true };
  }
  return {};
}
function serve(socket: Socket): void {
  if (sockets.size >= 32) {
    socket.destroy();
    return;
  }
  sockets.add(socket);
  let pending: Buffer[] = [];
  let pendingBytes = 0;
  let ended = false;
  let authenticated = false;
  let runBound = false;
  let boundToken = "";
  let chain = Promise.resolve();
  let timedOut = false;
  const timeout = setTimeout(() => {
    timedOut = true;
    socket.destroy();
  }, helloTimeoutMs);
  // An app that dies in the middle of an answer must not take the runner along.
  socket.on("error", () => socket.destroy());
  socket.on("close", () => {
    clearTimeout(timeout);
    sockets.delete(socket);
  });
  /** Ends the connection, after the replies that are still on their way. */
  const refuse = (id: string | null, code: string, message: string) => {
    ended = true;
    chain = chain.then(() => {
      send(socket, { id, error: errorMessage(code, message) });
      socket.end();
    });
  };
  // Returns false when the connection is finished.
  function processLine(lineBuf: Buffer): boolean {
    const line = lineBuf.toString("utf8");
    let raw: unknown;
    try {
      raw = JSON.parse(line);
    } catch {
      refuse(null, "INVALID_JSON", "Malformed JSON frame");
      return false;
    }
    const parsed = RequestSchema.safeParse(raw);
    if (!parsed.success) {
      const candidate =
        typeof raw === "object" && raw !== null && "id" in raw
          ? (raw as { id: unknown }).id
          : null;
      const id =
        typeof candidate === "string" && candidate.length <= 200
          ? candidate
          : null;
      refuse(id, "INVALID_REQUEST", "Request does not match the protocol");
      return false;
    }
    const request = parsed.data;
    if (!authenticated) {
      if (request.method !== "hello" || timedOut) {
        socket.destroy();
        return false;
      }
      const runId = runTokens.verify(request.token);
      const supplied = Buffer.from(request.token, "hex");
      const desktop =
        supplied.length === token.length && timingSafeEqual(supplied, token);
      if (
        (!desktop && !runId) ||
        request.hello.min_protocol > PROTOCOL_VERSION ||
        request.hello.max_protocol < PROTOCOL_VERSION
      ) {
        socket.destroy();
        return false;
      }
      authenticated = true;
      runBound = !desktop;
      if (!desktop) boundToken = request.token;
      if (runId) (socket as Socket & { runId?: string }).runId = runId;
      clearTimeout(timeout);
      chain = chain
        .then(async () =>
          send(socket, {
            id: request.id,
            result: await handle(socket, request),
          }),
        )
        .catch(() => {});
      return true;
    }
    if (request.method === "hello") {
      send(socket, {
        id: request.id,
        error: errorMessage(
          "ALREADY_AUTHENTICATED",
          "Connection is already authenticated",
        ),
      });
      return true;
    }
    const runId = (socket as Socket & { runId?: string }).runId;
    const mcpMethod = request.method.startsWith("mcp.");
    if (
      (runBound && (!runId || runTokens.verify(boundToken) !== runId)) ||
      (runBound &&
        !["mcp.agents", "mcp.delegate", "mcp.result"].includes(
          request.method,
        )) ||
      (!runBound && mcpMethod)
    ) {
      refuse(
        request.id,
        "FORBIDDEN",
        "Method is not allowed for this connection",
      );
      return false;
    }
    if (shuttingDown && request.method !== "shutdown") {
      send(socket, {
        id: request.id,
        error: errorMessage("SHUTTING_DOWN", "Runner is shutting down"),
      });
      return true;
    }
    active++;
    const finished = () => {
      active--;
      if (active === 0 && finalizeWhenIdle) finalizeWhenIdle();
    };
    const failed = (error: unknown) => {
      const e = error as Error & { code?: string };
      const known = [
        "INVALID_REQUEST",
        "INVALID_PATH",
        "DUPLICATE_PROJECT",
        "NOT_FOUND",
        "FORBIDDEN",
        "NOT_CONNECTED",
        "NOT_SUPPORTED",
        "NOT_INSTALLED",
        "ACK_REQUIRED",
        "SIGNED_OUT",
        "NOT_GIT",
        "LIMIT_REACHED",
        "PROJECT_IN_USE",
        "WORKTREE_HAS_WORK",
        "WORKTREE_IN_USE",
        "GIT_FAILED",
        "GIT_TIMEOUT",
        "GIT_NOT_FOUND",
        "MERGE_CONFLICT",
        "SHUTTING_DOWN",
        "RUN_ACTIVE",
        "RUN_HAS_COPY",
        "TERMINAL_FAILED",
        "REPLY_TOO_LARGE",
        "SITE",
        "NETWORK",
        "BUSY",
        "TOO_LARGE",
      ].includes(e.code ?? "");
      const response = {
        id: request.id,
        error: errorMessage(
          known ? e.code! : "REQUEST_FAILED",
          known ? e.message : "Request could not be completed",
        ),
      };
      send(socket, response);
    };
    chain = chain
      .then(async () => {
        try {
          if (shuttingDown && request.method !== "shutdown")
            throw fail("SHUTTING_DOWN", "Runner is shutting down");
          send(socket, {
            id: request.id,
            result: await handle(socket, request),
          });
        } catch (error) {
          failed(error);
        } finally {
          finished();
        }
      })
      .catch(() => {});
    return true;
  }
  socket.on("data", (chunk: Buffer) => {
    if (socket.destroyed || ended) return;
    if (!chunk.includes(0x0a)) {
      pending.push(chunk);
      pendingBytes += chunk.length;
      if (pendingBytes > MAX_FRAME) socket.destroy();
      return;
    }
    const all =
      pending.length === 0 ? chunk : Buffer.concat([...pending, chunk]);
    pending = [];
    pendingBytes = 0;
    let start = 0;
    let idx: number;
    while ((idx = all.indexOf(0x0a, start)) >= 0) {
      const lineBuf = all.subarray(start, idx);
      start = idx + 1;
      if (lineBuf.length > MAX_FRAME) {
        socket.destroy();
        return;
      }
      if (!processLine(Buffer.from(lineBuf))) return;
      if (socket.destroyed) return;
    }
    const rest = all.subarray(start);
    if (rest.length > MAX_FRAME) {
      socket.destroy();
      return;
    }
    if (rest.length) {
      const copy = Buffer.from(rest);
      pending = [copy];
      pendingBytes = copy.length;
    }
  });
}
function listen(): void {
  server = createServer((socket) => {
    if (shuttingDown || !ready) {
      socket.destroy();
      return;
    }
    serve(socket);
  });
  server.once("error", (error: NodeJS.ErrnoException) => {
    if (error.code === "EADDRINUSE") {
      console.error("Another Hive runner instance is already running");
      process.exitCode = 3;
    } else {
      console.error(
        `Unable to start runner socket: ${error.code ?? error.message}`,
      );
      process.exitCode = 1;
    }
    try {
      db.close();
    } catch {}
    try {
      startupLock.exec("ROLLBACK");
      startupLock.close();
    } catch {}
    process.exit(error.code === "EADDRINUSE" ? 3 : 1);
  });
  server.listen(socketPath, () => {
    ownsSocket = true;
    try {
      writeFileSync(tokenPath, token.toString("hex"), {
        mode: 0o600,
        flag: "w",
      });
      if (process.platform !== "win32") chmodSync(tokenPath, 0o600);
      ready = true;
      console.log("ready");
      renders.recover();
      setInterval(() => renders.sweep(), 3_600_000).unref();
      void runs.recover().catch(() => console.error("Run recovery failed"));
    } catch {
      console.error("Unable to write runner token");
      server.close(() => {
        try {
          rmSync(socketPath, { force: true });
        } catch {}
        ownsSocket = false;
        try {
          db.close();
        } catch {}
        try {
          startupLock.exec("ROLLBACK");
          startupLock.close();
        } catch {}
        process.exit(1);
      });
    }
  });
}
listen();
process.on("SIGTERM", shutdown);
process.on("SIGINT", shutdown);

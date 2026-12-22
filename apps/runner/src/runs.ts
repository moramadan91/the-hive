import { randomUUID } from "node:crypto";
import {
  appendFileSync,
  chmodSync,
  closeSync,
  existsSync,
  fstatSync,
  mkdirSync,
  openSync,
  readdirSync,
  readSync,
  realpathSync,
  statSync,
  unlinkSync,
} from "node:fs";
import { join, relative } from "node:path";
import type { DatabaseSync } from "node:sqlite";
import { transaction } from "@the-hive/database";
import { createRedactor, redact } from "@the-hive/security";
import {
  killIfSame,
  startProcess,
  type ManagedProcess,
} from "@the-hive/terminal";
import type { Git } from "./common.ts";
import { fail, userShell } from "./common.ts";
import { getSettings } from "./settings.ts";

const CAP = 10 * 1024 * 1024;
const LIMIT_LINE = "\n[The Hive: log limit reached]\n";
type Status =
  | "QUEUED"
  | "PREPARING_WORKSPACE"
  | "RUNNING"
  | "COMPLETED"
  | "FAILED"
  | "CANCELLED"
  | "BLOCKED";
export type RunRow = {
  id: string;
  project_id: string;
  worktree_id: string | null;
  command: string;
  cwd: string;
  status: Status;
  reason: string | null;
  exit_code: number | null;
  created_at: string;
  started_at: string | null;
  ended_at: string | null;
  log_size: number;
  log_truncated: boolean;
  command_redacted: boolean;
};
type DbRun = Omit<RunRow, "log_truncated" | "command_redacted"> & {
  log_truncated: number;
};
type Workspace = {
  id: string;
  project_id: string;
  run_id: string;
  path: string;
  branch: string;
  base_commit: string;
};
type Job = {
  id: string;
  original: string | null;
  isolated: boolean;
  cancelled: boolean;
  proc?: ManagedProcess;
  repoRoot: string | undefined;
  baseCommit: string | undefined;
};
function isoNow() {
  return new Date().toISOString();
}
function utf8Prefix(buffer: Buffer, max: number) {
  let n = Math.min(buffer.length, max);
  while (n > 0 && n < buffer.length && (buffer[n]! & 0xc0) === 0x80) n--;
  return n;
}

export class Runs {
  private readonly db: DatabaseSync;
  private readonly dataDir: string;
  private readonly worktreeRoot: string;
  private readonly env: () => Promise<Record<string, string>>;
  private readonly git: () => Promise<Git | null>;
  private readonly jobs = new Map<string, Job>();
  private readonly queue: string[] = [];
  private readonly startedThisSession = new Set<string>();
  private active = 0;
  private stopping = false;
  private readonly logQueues = new Map<string, Promise<void>>();
  private readonly logReady = new Set<string>();
  constructor(options: {
    db: DatabaseSync;
    dataDir: string;
    worktreeRoot: string;
    env(): Promise<Record<string, string>>;
    git(): Promise<Git | null>;
  }) {
    this.db = options.db;
    this.dataDir = options.dataDir;
    this.worktreeRoot = options.worktreeRoot;
    this.env = options.env;
    this.git = options.git;
  }
  private dbRow(id: string): DbRun | undefined {
    return this.db.prepare("SELECT * FROM runs WHERE id=?").get(id) as
      DbRun | undefined;
  }
  private row(id: string): RunRow | undefined {
    const r = this.dbRow(id);
    if (!r) return;
    return {
      ...r,
      log_truncated: !!r.log_truncated,
      command_redacted: r.command.includes("[redacted]"),
    };
  }
  private required(id: string): RunRow {
    const r = this.row(id);
    if (!r) throw fail("NOT_FOUND", "Run not found");
    return r;
  }
  list(): RunRow[] {
    const rows = this.db
      .prepare("SELECT * FROM runs ORDER BY created_at DESC,id DESC LIMIT 200")
      .all() as DbRun[];
    const out: RunRow[] = [];
    let size = 2;
    for (const r of rows) {
      const row = {
        ...r,
        log_truncated: !!r.log_truncated,
        command_redacted: r.command.includes("[redacted]"),
      };
      const n = JSON.stringify(row).length + (out.length ? 1 : 0);
      if (size + n > 800000) break;
      out.push(row);
      size += n;
    }
    return out;
  }
  async start(
    projectId: string,
    command: string,
    isolated: boolean,
  ): Promise<RunRow> {
    if (this.stopping) throw fail("SHUTTING_DOWN", "Runner is shutting down");
    const project = this.db
      .prepare("SELECT root_path FROM projects WHERE id=?")
      .get(projectId) as { root_path: string } | undefined;
    if (!project) throw fail("NOT_FOUND", "Project not found");
    let rootPath: string;
    try {
      if (!statSync(project.root_path).isDirectory()) throw new Error();
      rootPath = realpathSync.native(project.root_path);
    } catch {
      throw fail(
        "INVALID_PATH",
        "Project directory does not exist or cannot be accessed",
      );
    }
    let repoRoot: string | undefined;
    let baseCommit: string | undefined;
    if (isolated) {
      const g = await this.git();
      if (!g) throw fail("GIT_NOT_FOUND", "Git is not installed");
      const repo = await g.root(rootPath);
      const base = repo ? await g.head(rootPath) : null;
      if (!repo || !base)
        throw fail(
          "NOT_GIT",
          "This folder is not a Git repository with a commit",
        );
      repoRoot = repo;
      baseCommit = base;
    }
    if (this.stopping) throw fail("SHUTTING_DOWN", "Runner is shutting down");
    const id = randomUUID(),
      commandSafe = redact(command);
    this.db
      .prepare(
        "INSERT INTO runs(id,project_id,command,cwd,status) VALUES(?,?,?,?,?)",
      )
      .run(id, projectId, commandSafe, rootPath, "QUEUED");
    this.db
      .prepare(
        "INSERT INTO audit_events(id,event_type,details_json) VALUES(?,?,?)",
      )
      .run(
        randomUUID(),
        "run_started",
        JSON.stringify({ run_id: id, project_id: projectId }),
      );
    this.startedThisSession.add(id);
    const job: Job = {
      id,
      original: command,
      isolated,
      cancelled: false,
      repoRoot,
      baseCommit,
    };
    this.jobs.set(id, job);
    this.queue.push(id);
    void this.pump();
    return this.required(id);
  }
  private async pump() {
    if (this.stopping) return;
    let max = getSettings(this.db).parallel_runs;
    while (!this.stopping && this.active < max && this.queue.length) {
      const id = this.queue.shift()!,
        job = this.jobs.get(id);
      if (!job || job.cancelled) continue;
      this.active++;
      void this.execute(job)
        .catch(() => {})
        .finally(() => {
          this.active--;
          void this.pump();
        });
    }
  }
  private ensureLog(id: string) {
    if (this.logReady.has(id)) return;
    const dir = join(this.dataDir, "logs");
    mkdirSync(dir, { recursive: true, mode: 0o700 });
    if (process.platform !== "win32") chmodSync(dir, 0o700);
    const file = join(dir, `${id}.log`);
    const fd = openSync(file, "a", 0o600);
    try {
      if (process.platform !== "win32") chmodSync(file, 0o600);
    } finally {
      closeSync(fd);
    }
    this.logReady.add(id);
  }
  private append(id: string, text: string) {
    if (!text) return;
    const prev = this.logQueues.get(id) ?? Promise.resolve();
    const next = prev
      .then(() => {
        const r = this.dbRow(id);
        if (!r) return;
        this.ensureLog(id);
        const file = join(this.dataDir, "logs", `${id}.log`);
        const size = existsSync(file) ? statSync(file).size : 0;
        if (r.log_truncated) return;
        const bytes = Buffer.from(text);
        const reserved = Buffer.byteLength(LIMIT_LINE),
          ordinaryCap = CAP - reserved;
        let payload = bytes;
        let truncated = false;
        if (size + bytes.length > ordinaryCap) {
          const room = Math.max(0, ordinaryCap - size);
          const n = utf8Prefix(bytes, room);
          payload = Buffer.concat([
            bytes.subarray(0, n),
            Buffer.from(LIMIT_LINE),
          ]);
          truncated = true;
        }
        if (payload.length) {
          appendFileSync(file, payload);
          this.db
            .prepare(
              "UPDATE runs SET log_size=?,log_truncated=MAX(log_truncated,?) WHERE id=?",
            )
            .run(size + payload.length, truncated ? 1 : 0, id);
        }
      })
      .catch(() => {});
    this.logQueues.set(id, next);
    return next;
  }
  private end(
    job: Job,
    status: Status,
    reason: string | null,
    exit: number | null,
  ) {
    const now = isoNow();
    const result = this.db
      .prepare(
        "UPDATE runs SET status=?,reason=?,exit_code=?,ended_at=? WHERE id=? AND ended_at IS NULL",
      )
      .run(status, reason, exit, now, job.id);
    if (result.changes) {
      this.jobs.delete(job.id);
      this.queue.splice(
        0,
        this.queue.length,
        ...this.queue.filter((x) => x !== job.id),
      );
    }
    return this.row(job.id);
  }
  private async execute(job: Job) {
    let worktree: Workspace | undefined;
    // Every wait below is a chance for a cancel or a shutdown to arrive.
    const check = () => {
      if (job.cancelled || this.stopping) throw fail("STOPPED", "Stopped");
    };
    try {
      check();
      const { project_id, cwd: projectPath } = this.required(job.id);
      let cwd = projectPath;
      if (job.isolated) {
        const g = await this.git();
        check();
        if (!g) throw fail("GIT_NOT_FOUND", "Git is not installed");
        const root = job.repoRoot!;
        const base = job.baseCommit!;
        const short = job.id.slice(0, 8);
        const path = join(this.worktreeRoot, project_id.slice(0, 8), short);
        const branch = `the-hive/${short}`;
        const id = randomUUID();
        transaction(this.db, () => {
          this.db
            .prepare(
              "INSERT INTO worktrees(id,project_id,run_id,path,branch,base_commit) VALUES(?,?,?,?,?,?)",
            )
            .run(id, project_id, job.id, path, branch, base);
          this.db
            .prepare(
              "UPDATE runs SET status='PREPARING_WORKSPACE',worktree_id=? WHERE id=?",
            )
            .run(id, job.id);
        });
        worktree = {
          id,
          project_id,
          run_id: job.id,
          path,
          branch,
          base_commit: base,
        };
        await g.addWorktree(root, path, branch, base);
        check();
        cwd = join(path, relative(realpathSync.native(root), projectPath));
      }
      const env = { ...(await this.env()), HIVE_RUN_ID: job.id };
      check();
      this.ensureLog(job.id);
      const settings = getSettings(this.db);
      const command = job.original!;
      const redactor = createRedactor();
      const windows = process.platform === "win32";
      this.db
        .prepare(
          "UPDATE runs SET status='RUNNING',started_at=?,cwd=? WHERE id=?",
        )
        .run(isoNow(), cwd, job.id);
      const proc = startProcess({
        executable: windows ? (process.env.ComSpec ?? "cmd.exe") : userShell(),
        args: windows ? ["/d", "/s", "/c", `"${command}"`] : ["-lc", command],
        windowsVerbatimArguments: windows,
        cwd,
        env,
        timeLimitMs: settings.time_limit_min * 60000,
        silenceLimitMs: settings.silence_limit_min * 60000,
        onOutput: (text) => {
          void this.append(job.id, redactor.push(text));
        },
      });
      job.proc = proc;
      job.original = null;
      this.db
        .prepare("UPDATE runs SET pid=?,pid_started=? WHERE id=?")
        .run(proc.pid, await proc.started, job.id);
      const outcome = await proc.done;
      await this.append(job.id, redactor.end());
      const code = outcome.exit_code;
      if (this.stopping) this.end(job, "BLOCKED", "device_restarted", code);
      else if (outcome.reason === "cancelled")
        this.end(job, "CANCELLED", "user_cancelled", code);
      else if (outcome.reason === "exited")
        this.end(job, code === 0 ? "COMPLETED" : "FAILED", null, code);
      else this.end(job, "FAILED", outcome.reason, code);
    } catch {
      // Nothing ran yet, so the copy holds nothing worth keeping.
      if (worktree) {
        const g = await this.git().catch(() => null);
        await g
          ?.removeWorktree(
            job.repoRoot!,
            worktree.path,
            worktree.branch,
            worktree.base_commit,
            true,
          )
          .catch(() => {});
        this.db.prepare("DELETE FROM worktrees WHERE id=?").run(worktree.id);
      }
      if (this.stopping) this.end(job, "BLOCKED", "device_restarted", null);
      else if (job.cancelled)
        this.end(job, "CANCELLED", "user_cancelled", null);
      else
        this.end(
          job,
          "FAILED",
          job.isolated ? "workspace_failed" : "spawn_failed",
          null,
        );
    }
  }
  async cancel(id: string): Promise<RunRow> {
    const r = this.required(id);
    if (r.ended_at) return r;
    const job = this.jobs.get(id);
    if (!job) return r;
    if (r.status === "QUEUED") {
      job.cancelled = true;
      return this.end(job, "CANCELLED", "user_cancelled", null)!;
    }
    if (r.status === "PREPARING_WORKSPACE") {
      job.cancelled = true;
      return r;
    }
    job.cancelled = true;
    job.proc?.cancel();
    return this.row(id)!;
  }
  log(id: string, after: number) {
    this.required(id);
    const file = join(this.dataDir, "logs", `${id}.log`);
    let fd: number;
    try {
      fd = openSync(file, "r");
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code === "ENOENT")
        return { data: "", next: Math.max(0, after), size: 0 };
      throw e;
    }
    try {
      const size = fstatSync(fd).size,
        start = Math.min(Math.max(0, Math.floor(after)), size);
      if (start >= size) return { data: "", next: size, size };
      const buf = Buffer.alloc(Math.min(128 * 1024, size - start));
      const n = readSync(fd, buf, 0, buf.length, start);
      let begin = 0;
      while (begin < n && (buf[begin]! & 0xc0) === 0x80) begin++;
      // Leave a character that continues past this part for the next one.
      let end = n;
      if (start + n < size) {
        let lead = n - 1;
        while (lead > begin && (buf[lead]! & 0xc0) === 0x80) lead--;
        const byte = buf[lead]!;
        const length = byte < 0xc0 ? 1 : byte < 0xe0 ? 2 : byte < 0xf0 ? 3 : 4;
        if (lead + length > n) end = lead;
      }
      return {
        data: buf.subarray(begin, end).toString("utf8"),
        next: start + end,
        size,
      };
    } finally {
      closeSync(fd);
    }
  }
  remove(id: string) {
    const r = this.required(id);
    if (!r.ended_at) throw fail("RUN_ACTIVE", "Stop the run first");
    if (r.worktree_id)
      throw fail("RUN_HAS_COPY", "Delete its copy in Git and Diff first");
    try {
      unlinkSync(join(this.dataDir, "logs", `${id}.log`));
    } catch {}
    return {
      removed:
        this.db.prepare("DELETE FROM runs WHERE id=?").run(id).changes === 1,
    };
  }
  removeProject(projectId: string) {
    const rows = this.db
      .prepare("SELECT id FROM runs WHERE project_id=?")
      .all(projectId) as Array<{ id: string }>;
    for (const r of rows)
      try {
        unlinkSync(join(this.dataDir, "logs", `${r.id}.log`));
      } catch {}
  }
  hasActive(filter: { projectId?: string; worktreeId?: string }) {
    const clauses = ["ended_at IS NULL"],
      values: string[] = [];
    if (filter.projectId) {
      clauses.push("project_id=?");
      values.push(filter.projectId);
    }
    if (filter.worktreeId) {
      clauses.push("worktree_id=?");
      values.push(filter.worktreeId);
    }
    return !!this.db
      .prepare(`SELECT 1 FROM runs WHERE ${clauses.join(" AND ")} LIMIT 1`)
      .get(...values);
  }
  settingsChanged() {
    void this.pump();
  }
  async recover() {
    for (const r of this.db
      .prepare("SELECT id,pid,pid_started FROM runs WHERE ended_at IS NULL")
      .all() as Array<{
      id: string;
      pid: number | null;
      pid_started: string | null;
    }>) {
      if (this.startedThisSession.has(r.id)) continue;
      if (r.pid && r.pid_started) await killIfSame(r.pid, r.pid_started);
      this.db
        .prepare(
          "UPDATE runs SET status='BLOCKED',reason='device_restarted',ended_at=? WHERE id=? AND ended_at IS NULL",
        )
        .run(isoNow(), r.id);
    }
    for (const w of this.db
      .prepare("SELECT * FROM worktrees")
      .all() as Workspace[]) {
      if (existsSync(w.path)) continue;
      const p = this.db
          .prepare("SELECT root_path FROM projects WHERE id=?")
          .get(w.project_id) as { root_path: string } | undefined,
        g = await this.git();
      if (!p || !g) continue;
      try {
        await g.removeWorktree(
          p.root_path,
          w.path,
          w.branch,
          w.base_commit,
          false,
        );
        this.db.prepare("DELETE FROM worktrees WHERE id=?").run(w.id);
      } catch (e) {
        if ((e as { code?: string }).code === "WORKTREE_HAS_WORK") continue;
      }
    }
    const retention = getSettings(this.db).retention_days;
    if (retention !== null) {
      const cutoff = new Date(Date.now() - retention * 86400000).toISOString();
      const rows = this.db
        .prepare(
          "SELECT id FROM runs WHERE ended_at IS NOT NULL AND ended_at<? AND worktree_id IS NULL",
        )
        .all(cutoff) as Array<{ id: string }>;
      for (const r of rows) {
        try {
          unlinkSync(join(this.dataDir, "logs", `${r.id}.log`));
        } catch {}
        this.db.prepare("DELETE FROM runs WHERE id=?").run(r.id);
      }
    }
    const dir = join(this.dataDir, "logs");
    if (existsSync(dir))
      for (const name of readdirSync(dir)) {
        if (!/^[0-9a-f-]{36}\.log$/i.test(name)) continue;
        const id = name.slice(0, -4);
        if (!this.db.prepare("SELECT 1 FROM runs WHERE id=?").get(id))
          try {
            unlinkSync(join(dir, name));
          } catch {}
      }
  }
  async shutdown() {
    this.stopping = true;
    for (const job of this.jobs.values()) {
      if (job.proc) job.proc.cancel();
      else job.cancelled = true;
    }
    for (const id of [...this.queue]) {
      const j = this.jobs.get(id);
      if (j) this.end(j, "BLOCKED", "device_restarted", null);
    }
    const deadline = Date.now() + 6000;
    while (this.active && Date.now() < deadline)
      await new Promise((r) => setTimeout(r, 15));
    for (const j of this.jobs.values())
      this.end(j, "BLOCKED", "device_restarted", null);
    const leftovers = this.db
      .prepare("SELECT id FROM runs WHERE ended_at IS NULL")
      .all() as Array<{ id: string }>;
    for (const { id } of leftovers) {
      const job = this.jobs.get(id) ?? {
        id,
        original: null,
        isolated: false,
        cancelled: false,
        repoRoot: undefined,
        baseCommit: undefined,
      };
      this.end(job, "BLOCKED", "device_restarted", null);
    }
  }
}

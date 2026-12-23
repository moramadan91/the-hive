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
import {
  createLineReader,
  prepareInvocation,
  type Connections,
} from "./connections.ts";
import type { AgentFailure, AgentLimits } from "@the-hive/api-contracts";

const CAP = 10 * 1024 * 1024;
const OPEN_PLANS = "SELECT id FROM plans WHERE ended_at IS NULL";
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
  agent_id: string | null;
  access: "read" | "edit" | null;
  parent_run_id: string | null;
  summary: string | null;
  failure: AgentFailure | null;
  input_tokens: number | null;
  output_tokens: number | null;
  may_delegate: boolean;
  model: string | null;
  effort: string | null;
  remote_device_id: string | null;
  plan_id: string | null;
  plan_role: PlanRole | null;
  /** The SEO skill it worked with. */
  skill_name: string | null;
};
type PlanRole = "plan" | "work" | "review" | "check";
/** A run that belongs to a plan tells it how it ended, with the whole answer. */
export type PlanLink = {
  id: string;
  role: PlanRole;
  onEnd(row: RunRow, text: string): void;
};
/** One program of a render. */
export type Step = {
  executable: string;
  args: string[];
  windowsVerbatimArguments?: boolean;
  /** Instead of the project's folder. */
  cwd?: string;
  stdin?: string;
  timeLimitMs?: number;
  /** Its answers are for The Hive, not for the log. */
  quietStdout?: boolean;
  onOutput?(text: string): void;
};
/** Work made of programs that The Hive starts itself. One at a time. */
export type Tool = {
  /** The run is saved, but has not started. */
  created(id: string): void;
  /** `step` gives the exit code. A stop or a limit ends the whole tool. */
  run(
    id: string,
    step: (step: Step) => Promise<number | null>,
    /** Throws when the person stopped the tool. */
    goOn: () => void,
  ): Promise<{ ok: boolean; exit_code: number | null; summary: string }>;
};
/** How the person's own shell runs a command. */
export function shellStep(command: string): Step {
  return process.platform === "win32"
    ? {
        executable: process.env.ComSpec ?? "cmd.exe",
        args: ["/d", "/s", "/c", `"${command}"`],
        windowsVerbatimArguments: true,
      }
    : { executable: userShell(), args: ["-lc", command] };
}
type DbRun = Omit<
  RunRow,
  "log_truncated" | "command_redacted" | "may_delegate"
> & {
  log_truncated: number;
  may_delegate: number;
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
  agentId?: string;
  access?: "read" | "edit";
  mayDelegate?: boolean;
  model?: string | null;
  effort?: string | null;
  parent?: string;
  direct?: boolean;
  done: Promise<void>;
  resolveDone: () => void;
  cwd?: string;
  pendingChildren?: number;
  plan?: PlanLink;
  tool?: Tool;
  answer?: string;
  /** What the agent gets instead of the words shown to the person. */
  prompt?: string;
};
/** Enough for a list. An answer to an SEO skill is kept whole, see get(). */
const SUMMARY = 4000;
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
  private readonly connections:
    | Pick<Connections, "invocation" | "markSignedOut" | "isConnected">
    | undefined;
  private readonly delegation:
    { config(runId: string): string; release(runId: string): void } | undefined;
  private readonly onLimits:
    ((agentId: string, limits: AgentLimits) => void) | undefined;
  private readonly jobs = new Map<string, Job>();
  private readonly queue: string[] = [];
  private readonly startedThisSession = new Set<string>();
  private active = 0;
  private toolActive = false;
  private stopping = false;
  private readonly logQueues = new Map<string, Promise<void>>();
  private readonly logReady = new Set<string>();
  constructor(options: {
    db: DatabaseSync;
    dataDir: string;
    worktreeRoot: string;
    env(): Promise<Record<string, string>>;
    git(): Promise<Git | null>;
    connections?: Pick<
      Connections,
      "invocation" | "markSignedOut" | "isConnected"
    >;
    delegation?: {
      config(runId: string): string;
      release(runId: string): void;
    };
    onLimits?: (agentId: string, limits: AgentLimits) => void;
  }) {
    this.db = options.db;
    this.dataDir = options.dataDir;
    this.worktreeRoot = options.worktreeRoot;
    this.env = options.env;
    this.git = options.git;
    this.connections = options.connections;
    this.delegation = options.delegation;
    this.onLimits = options.onLimits;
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
      may_delegate: !!r.may_delegate,
    };
  }
  private required(id: string): RunRow {
    const r = this.row(id);
    if (!r) throw fail("NOT_FOUND", "Run not found");
    return r;
  }
  get(id: string) {
    return this.row(id);
  }
  list(): RunRow[] {
    const rows = this.db
      .prepare(
        "SELECT * FROM runs WHERE id NOT IN (SELECT run_id FROM renders) ORDER BY created_at DESC,id DESC LIMIT 200",
      )
      .all() as DbRun[];
    const out: RunRow[] = [];
    let size = 2;
    for (const r of rows) {
      const row = {
        ...r,
        log_truncated: !!r.log_truncated,
        command_redacted: r.command.includes("[redacted]"),
        may_delegate: !!r.may_delegate,
        summary: r.summary?.slice(0, SUMMARY) ?? null,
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
    return this.create(projectId, command, isolated);
  }
  private async create(
    projectId: string,
    command: string,
    isolated: boolean,
    fields: {
      agentId?: string;
      access?: "read" | "edit";
      mayDelegate?: boolean;
      model?: string | null;
      effort?: string | null;
      parent?: string;
      direct?: boolean;
      baseCommit?: string;
      repoRoot?: string;
      cwd?: string;
      id?: string;
      remoteDevice?: string;
      plan?: PlanLink;
      tool?: Tool;
      skill?: { name: string; prompt: string };
    } = {},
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
    if (fields.cwd) rootPath = fields.cwd;
    let repoRoot: string | undefined = fields.repoRoot;
    let baseCommit: string | undefined = fields.baseCommit;
    if (isolated && !repoRoot) {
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
    const id = fields.id ?? randomUUID(),
      commandSafe = redact(command);
    this.db
      .prepare(
        "INSERT INTO runs(id,project_id,command,cwd,status,agent_id,access,parent_run_id,may_delegate,model,effort,remote_device_id,plan_id,plan_role,skill_name) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
      )
      .run(
        id,
        projectId,
        commandSafe,
        rootPath,
        "QUEUED",
        fields.agentId ?? null,
        fields.access ?? null,
        fields.parent ?? null,
        fields.mayDelegate ? 1 : 0,
        fields.model ?? null,
        fields.effort ?? null,
        fields.remoteDevice ?? null,
        fields.plan?.id ?? null,
        fields.plan?.role ?? null,
        fields.skill?.name ?? null,
      );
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
    fields.tool?.created(id);
    const job: Job = {
      id,
      original: command,
      isolated,
      cancelled: false,
      done: Promise.resolve(),
      resolveDone: () => {},
      repoRoot,
      baseCommit,
      ...(fields.agentId ? { agentId: fields.agentId } : {}),
      ...(fields.access ? { access: fields.access } : {}),
      ...(fields.mayDelegate !== undefined
        ? { mayDelegate: fields.mayDelegate }
        : {}),
      model: fields.model ?? null,
      effort: fields.effort ?? null,
      ...(fields.parent ? { parent: fields.parent } : {}),
      ...(fields.direct ? { direct: true } : {}),
      ...(fields.cwd ? { cwd: fields.cwd } : {}),
      ...(fields.plan ? { plan: fields.plan } : {}),
      ...(fields.tool ? { tool: fields.tool } : {}),
      ...(fields.skill ? { prompt: fields.skill.prompt } : {}),
    };
    job.done = new Promise<void>((resolve) => {
      job.resolveDone = resolve;
    });
    this.jobs.set(id, job);
    if (fields.direct) {
      void this.execute(job).catch(() => {});
    } else {
      this.queue.push(id);
      void this.pump();
    }
    return this.required(id);
  }
  async startAgent(input: {
    projectId: string;
    agentId: string;
    prompt: string;
    access: "read" | "edit";
    mayDelegate: boolean;
    model?: string | null;
    effort?: string | null;
    parent?: string;
    /** A phone's task: its id is saved before it starts. */
    id?: string;
    remoteDevice?: string;
    /** A place that exists already. Edits there need no copy of their own. */
    cwd?: string;
    repoRoot?: string;
    baseCommit?: string;
    plan?: PlanLink;
    skill?: { name: string; prompt: string };
  }): Promise<RunRow> {
    if (!this.connections?.isConnected(input.agentId))
      throw fail("NOT_CONNECTED", "Agent is not connected");
    if (input.mayDelegate && input.agentId !== "claude")
      throw fail("INVALID_REQUEST", "Only Claude Code can delegate");
    const isolated = input.access === "edit" && !input.cwd;
    return this.create(input.projectId, input.prompt, isolated, {
      agentId: input.agentId,
      access: input.access,
      mayDelegate: input.mayDelegate,
      model: input.model ?? null,
      effort: input.effort ?? null,
      ...(input.id ? { id: input.id } : {}),
      ...(input.remoteDevice ? { remoteDevice: input.remoteDevice } : {}),
      ...(input.parent ? { parent: input.parent } : {}),
      ...(input.cwd ? { cwd: input.cwd } : {}),
      ...(input.repoRoot ? { repoRoot: input.repoRoot } : {}),
      ...(input.baseCommit ? { baseCommit: input.baseCommit } : {}),
      ...(input.plan ? { plan: input.plan } : {}),
      ...(input.skill ? { skill: input.skill } : {}),
    });
  }
  /** A render. Counted as a change, since it leaves a file. */
  startTool(input: {
    projectId: string;
    title: string;
    tool: Tool;
    id?: string;
    remoteDevice?: string;
  }) {
    const { projectId, title, ...fields } = input;
    return this.create(projectId, title, false, { ...fields, access: "edit" });
  }
  /** The command a person gave a plan, run in the plan's copy. */
  check(input: {
    projectId: string;
    command: string;
    cwd: string;
    parent: string;
    plan: PlanLink;
  }) {
    const { projectId, command, ...fields } = input;
    return this.create(projectId, command, false, fields);
  }
  async delegate(
    leadId: string,
    input: { agent: string; task: string; access: "read" | "edit" },
  ) {
    const lead = this.jobs.get(leadId);
    const leadRow = this.row(leadId);
    if (!lead || !leadRow || leadRow.ended_at || !lead.mayDelegate)
      throw fail("FORBIDDEN", "Run cannot delegate");
    if (
      input.agent === lead.agentId ||
      !this.connections?.isConnected(input.agent) ||
      !this.connections.invocation
    )
      throw fail("NOT_FOUND", "Agent not found");
    const total = (
      this.db
        .prepare("SELECT COUNT(*) AS n FROM runs WHERE parent_run_id=?")
        .get(leadId) as { n: number }
    ).n;
    const active = (
      this.db
        .prepare(
          "SELECT COUNT(*) AS n FROM runs WHERE parent_run_id=? AND ended_at IS NULL",
        )
        .get(leadId) as { n: number }
    ).n;
    const pending = lead.pendingChildren ?? 0;
    if (total + pending >= 10 || active + pending >= 3)
      throw fail("LIMIT_REACHED", "Delegation limit reached");
    lead.pendingChildren = pending + 1;
    try {
      const child = await this.create(
        leadRow.project_id,
        input.task,
        input.access === "edit",
        {
          agentId: input.agent,
          access: input.access,
          mayDelegate: false,
          parent: leadId,
          direct: true,
          ...(input.access === "edit" && lead.repoRoot && lead.baseCommit
            ? { repoRoot: lead.repoRoot, baseCommit: lead.baseCommit }
            : {}),
          ...(input.access === "read" && lead.cwd ? { cwd: lead.cwd } : {}),
        },
      );
      if (!this.jobs.has(leadId)) await this.cancel(child.id);
      return { task_id: child.id };
    } finally {
      lead.pendingChildren!--;
    }
  }
  async result(leadId: string, taskId: string, waitSeconds: number) {
    const row = this.row(taskId);
    if (!row || row.parent_run_id !== leadId)
      throw fail("NOT_FOUND", "Task not found");
    const job = this.jobs.get(taskId);
    if (job && waitSeconds > 0) {
      let timer: ReturnType<typeof setTimeout> | undefined;
      await Promise.race([
        job.done,
        new Promise<void>((resolve) => {
          timer = setTimeout(resolve, waitSeconds * 1000);
        }),
      ]);
      if (timer) clearTimeout(timer);
    }
    return this.required(taskId);
  }
  private async pump() {
    if (this.stopping) return;
    const max = getSettings(this.db).parallel_runs;
    for (const id of [...this.queue]) {
      const job = this.jobs.get(id);
      if (job?.tool ? this.toolActive : this.active >= max) continue;
      this.queue.splice(this.queue.indexOf(id), 1);
      if (!job || job.cancelled) continue;
      if (job.tool) {
        this.toolActive = true;
        void this.executeTool(job, job.tool).finally(() => {
          this.toolActive = false;
          void this.pump();
        });
        continue;
      }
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
      job.resolveDone();
      this.jobs.delete(job.id);
      if (job.mayDelegate) this.delegation?.release(job.id);
      for (const child of this.jobs.values())
        if (child.parent === job.id) void this.cancel(child.id);
      this.queue.splice(
        0,
        this.queue.length,
        ...this.queue.filter((x) => x !== job.id),
      );
      // After a shutdown the plan is picked up by its own recovery.
      if (reason !== "device_restarted")
        job.plan?.onEnd(this.required(job.id), job.answer ?? "");
    }
    return this.row(job.id);
  }
  private async execute(job: Job) {
    let dispose = async () => {};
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
      job.cwd = cwd;
      let agent:
        | Awaited<
            ReturnType<NonNullable<typeof this.connections>["invocation"]>
          >
        | undefined;
      let mcpConfig: string | null = job.mayDelegate
        ? (this.delegation?.config(job.id) ?? null)
        : null;
      if (job.agentId) agent = await this.connections!.invocation(job.agentId);
      check();
      const invocation =
        agent &&
        (await prepareInvocation(agent.adapter, {
          prompt: job.prompt ?? command,
          access: job.access!,
          cwd,
          mcp_config: mcpConfig,
          model: job.model ?? null,
          effort: job.effort ?? null,
        }));
      if (invocation) dispose = invocation.dispose;
      check();
      const agentLines: AgentFailure[] = [];
      let lastMessage = "";
      let inputTokens = 0,
        outputTokens = 0;
      let stderr = "";
      const reader = agent
        ? createLineReader((raw) => {
            for (const line of agent!.adapter.parseLine(raw)) {
              const clean = (s: string) => redact(s);
              if (line.type === "message" || line.type === "result") {
                const duplicate =
                  line.type === "result" && line.text === lastMessage;
                lastMessage = line.text;
                if (!duplicate)
                  void this.append(job.id, `${clean(line.text)}\n`);
              } else if (line.type === "command")
                void this.append(job.id, `$ ${clean(line.text)}\n`);
              else if (line.type === "file")
                void this.append(job.id, `[file] ${clean(line.path)}\n`);
              else if (line.type === "tool")
                void this.append(
                  job.id,
                  `[tool] ${clean(line.name)}${line.detail ? `: ${clean(line.detail)}` : ""}\n`,
                );
              else if (line.type === "denied")
                void this.append(job.id, `[not allowed] ${clean(line.name)}\n`);
              else if (line.type === "usage") {
                inputTokens += line.input_tokens;
                outputTokens += line.output_tokens;
              } else if (line.type === "limits") {
                this.onLimits?.(job.agentId!, line.limits);
              } else if (line.type === "failed") {
                agentLines.push(line.reason);
                lastMessage = line.text;
                void this.append(job.id, `${clean(line.text)}\n`);
              }
            }
          })
        : undefined;
      const proc = startProcess({
        executable:
          agent?.path ??
          (windows ? (process.env.ComSpec ?? "cmd.exe") : userShell()),
        args:
          invocation?.args ??
          (windows ? ["/d", "/s", "/c", `"${command}"`] : ["-lc", command]),
        ...(invocation ? { stdin: invocation.stdin } : {}),
        windowsVerbatimArguments: agent ? false : windows,
        cwd,
        env,
        timeLimitMs: settings.time_limit_min * 60000,
        silenceLimitMs: settings.silence_limit_min * 60000,
        onOutput: (text, stream) => {
          if (!agent) void this.append(job.id, redactor.push(text));
          else if (stream === "stdout") reader!(text);
          else stderr = (stderr + text).slice(-8192);
        },
      });
      job.proc = proc;
      job.original = null;
      this.db
        .prepare("UPDATE runs SET pid=?,pid_started=? WHERE id=?")
        .run(proc.pid, await proc.started, job.id);
      const outcome = await proc.done;
      if (agent) reader!("\n");
      await this.append(job.id, redactor.end());
      const code = outcome.exit_code;
      job.answer = lastMessage;
      if (job.agentId) {
        const failure =
          outcome.reason === "cancelled"
            ? undefined
            : (agentLines[0] ?? (code === 0 ? undefined : "other"));
        if (failure === "signed_out")
          this.connections?.markSignedOut(job.agentId);
        if (failure) await this.append(job.id, redact(stderr));
        this.db
          .prepare(
            "UPDATE runs SET summary=?,failure=?,input_tokens=?,output_tokens=? WHERE id=?",
          )
          .run(
            redact(lastMessage).slice(0, job.prompt ? 100_000 : SUMMARY),
            failure ?? null,
            inputTokens,
            outputTokens,
            job.id,
          );
        if (this.stopping) this.end(job, "BLOCKED", "device_restarted", code);
        else if (outcome.reason === "cancelled")
          this.end(job, "CANCELLED", "user_cancelled", code);
        else if (outcome.reason !== "exited")
          this.end(job, "FAILED", outcome.reason, code);
        else
          this.end(
            job,
            code === 0 && !failure ? "COMPLETED" : "FAILED",
            null,
            code,
          );
        return;
      }
      if (this.stopping) this.end(job, "BLOCKED", "device_restarted", code);
      else if (outcome.reason === "cancelled")
        this.end(job, "CANCELLED", "user_cancelled", code);
      else if (outcome.reason === "exited")
        this.end(job, code === 0 ? "COMPLETED" : "FAILED", null, code);
      else this.end(job, "FAILED", outcome.reason, code);
    } catch {
      job.proc?.cancel();
      // Nothing ran yet, so the copy holds nothing worth keeping.
      if (worktree && !job.proc) {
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
    } finally {
      await dispose();
    }
  }
  private async executeTool(job: Job, tool: Tool) {
    let limit: string | null = null;
    const goOn = () => {
      if (job.cancelled || this.stopping) throw fail("STOPPED", "Stopped");
    };
    try {
      const { cwd } = this.required(job.id);
      this.ensureLog(job.id);
      const env = { ...(await this.env()), HIVE_RUN_ID: job.id };
      // A stop during that wait has already ended the run.
      goOn();
      this.db
        .prepare("UPDATE runs SET status='RUNNING',started_at=? WHERE id=?")
        .run(isoNow(), job.id);
      const work = async (step: Step) => {
        goOn();
        const redactor = createRedactor();
        const proc = startProcess({
          executable: step.executable,
          args: step.args,
          windowsVerbatimArguments: step.windowsVerbatimArguments ?? false,
          cwd: step.cwd ?? cwd,
          env,
          ...(step.stdin === undefined ? {} : { stdin: step.stdin }),
          // A long film may take all day, but a silent program is stuck.
          timeLimitMs: step.timeLimitMs ?? 24 * 3600_000,
          silenceLimitMs: 3600_000,
          onOutput: (text, stream) => {
            step.onOutput?.(text);
            if (!step.quietStdout || stream === "stderr")
              void this.append(job.id, redactor.push(text));
          },
        });
        job.proc = proc;
        this.db
          .prepare("UPDATE runs SET pid=?,pid_started=? WHERE id=?")
          .run(proc.pid, await proc.started, job.id);
        const outcome = await proc.done;
        await this.append(job.id, redactor.end());
        if (outcome.reason !== "exited") {
          limit = outcome.reason;
          throw fail("STOPPED", "Stopped");
        }
        return outcome.exit_code;
      };
      const result = await tool.run(job.id, work, goOn);
      goOn();
      this.db
        .prepare("UPDATE runs SET summary=? WHERE id=?")
        .run(redact(result.summary), job.id);
      this.end(job, result.ok ? "COMPLETED" : "FAILED", null, result.exit_code);
    } catch {
      job.proc?.cancel();
      if (this.stopping) this.end(job, "BLOCKED", "device_restarted", null);
      else if (job.cancelled)
        this.end(job, "CANCELLED", "user_cancelled", null);
      else this.end(job, "FAILED", limit ?? "spawn_failed", null);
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
    if (
      this.db
        .prepare(`SELECT 1 FROM runs WHERE id=? AND plan_id IN (${OPEN_PLANS})`)
        .get(id)
    )
      throw fail("RUN_ACTIVE", "This run belongs to a plan that is still open");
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
          `SELECT id FROM runs WHERE ended_at IS NOT NULL AND ended_at<? AND worktree_id IS NULL AND (plan_id IS NULL OR plan_id NOT IN (${OPEN_PLANS}))`,
        )
        .all(cutoff) as Array<{ id: string }>;
      for (const r of rows) {
        try {
          unlinkSync(join(this.dataDir, "logs", `${r.id}.log`));
        } catch {}
        this.db.prepare("DELETE FROM runs WHERE id=?").run(r.id);
      }
      this.db
        .prepare(
          "DELETE FROM plans WHERE ended_at IS NOT NULL AND ended_at<? AND worktree_id IS NULL",
        )
        .run(cutoff);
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
    while (this.jobs.size && Date.now() < deadline)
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
        done: Promise.resolve(),
        resolveDone: () => {},
      };
      this.end(job, "BLOCKED", "device_restarted", null);
    }
  }
}

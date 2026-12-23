import { spawn } from "node:child_process";
import { homedir } from "node:os";
import { StringDecoder } from "node:string_decoder";
import type { DatabaseSync } from "node:sqlite";
import type { AgentLimits, CliAdapter } from "@the-hive/api-contracts";
import { executableInvocation } from "@the-hive/terminal";
import type { Connections } from "./connections.ts";

export type Count = {
  tasks: number;
  input_tokens: number;
  output_tokens: number;
};
export type UsageCard = {
  agent_id: string;
  name: string;
  limits: AgentLimits | null;
  source: string | null;
  checked_at: string | null;
  can_read: boolean;
  error: boolean;
  counted: { today: Count; week: Count; month: Count };
};

const OUTPUT_LIMIT = 256 * 1024;
const DAY = 24 * 60 * 60 * 1000;

function clean(limits: AgentLimits): AgentLimits {
  const windows = limits && Array.isArray(limits.windows) ? limits.windows : [];
  return {
    plan: typeof limits?.plan === "string" ? limits.plan : null,
    windows: windows.flatMap((w) => {
      if (
        !w ||
        typeof w.used_percent !== "number" ||
        !Number.isFinite(w.used_percent)
      )
        return [];
      return [
        {
          minutes:
            typeof w.minutes === "number" && Number.isFinite(w.minutes)
              ? w.minutes
              : null,
          label: typeof w.label === "string" ? w.label : null,
          used_percent: Math.min(100, Math.max(0, w.used_percent)),
          resets_at: typeof w.resets_at === "string" ? w.resets_at : null,
        },
      ];
    }),
  };
}

type Saved = { limits: AgentLimits | null; checked_at: string };

export class Usage {
  private readonly db: DatabaseSync;
  private readonly connections: Pick<
    Connections,
    "adapters" | "invocation" | "list"
  >;
  private readonly env: () => Promise<Record<string, string>>;
  private readonly timeoutMs: number;
  private readonly inflight = new Map<string, Promise<AgentLimits | null>>();

  constructor(options: {
    db: DatabaseSync;
    connections: Pick<Connections, "adapters" | "invocation" | "list">;
    env: () => Promise<Record<string, string>>;
    /** How long to wait for a program's answer. Default 15 seconds. */
    timeoutMs?: number;
  }) {
    this.db = options.db;
    this.connections = options.connections;
    this.env = options.env;
    this.timeoutMs = options.timeoutMs ?? 15000;
  }

  save(agentId: string, limits: AgentLimits): void {
    this.store(agentId, limits);
  }

  private store(agentId: string, limits: AgentLimits): Saved {
    const cleaned = clean(limits);
    const checked_at = new Date().toISOString();
    this.db
      .prepare(
        "INSERT INTO agent_limits(agent_id,limits_json,checked_at) VALUES(?,?,?) " +
          "ON CONFLICT(agent_id) DO UPDATE SET limits_json=excluded.limits_json,checked_at=excluded.checked_at",
      )
      .run(agentId, JSON.stringify(cleaned), checked_at);
    return { limits: cleaned, checked_at };
  }

  private saved(agentId: string): Saved | null {
    const row = this.db
      .prepare(
        "SELECT limits_json,checked_at FROM agent_limits WHERE agent_id=?",
      )
      .get(agentId) as { limits_json: string; checked_at: string } | undefined;
    if (!row) return null;
    let limits: AgentLimits | null = null;
    try {
      const parsed: unknown = JSON.parse(row.limits_json);
      if (parsed && typeof parsed === "object") limits = parsed as AgentLimits;
    } catch {}
    return { limits, checked_at: row.checked_at };
  }

  exhausted(agentId: string): boolean {
    const saved = this.saved(agentId);
    if (!saved?.limits || !Array.isArray(saved.limits.windows)) return false;
    const now = Date.now();
    const checked = Date.parse(saved.checked_at);
    return saved.limits.windows.some((w) => {
      if (!w || typeof w.used_percent !== "number" || !(w.used_percent >= 100))
        return false;
      if (typeof w.resets_at === "string") return Date.parse(w.resets_at) > now;
      return Number.isFinite(checked) && now - checked < 60 * 60 * 1000;
    });
  }

  private count(agentId: string, since: string): Count {
    const row = this.db
      .prepare(
        "SELECT COUNT(*) AS tasks,COALESCE(SUM(input_tokens),0) AS input_tokens," +
          "COALESCE(SUM(output_tokens),0) AS output_tokens " +
          "FROM runs WHERE agent_id=? AND created_at>=?",
      )
      .get(agentId, since) as Count;
    return {
      tasks: Number(row.tasks) || 0,
      input_tokens: Number(row.input_tokens) || 0,
      output_tokens: Number(row.output_tokens) || 0,
    };
  }

  async list(refresh: boolean): Promise<UsageCard[]> {
    const agents = (await this.connections.list(false)).filter(
      (a) => a.state === "connected",
    );
    const now = new Date();
    const midnight = new Date(now);
    midnight.setHours(0, 0, 0, 0);
    const since = {
      today: midnight.toISOString(),
      week: new Date(now.getTime() - 7 * DAY).toISOString(),
      month: new Date(now.getTime() - 30 * DAY).toISOString(),
    };
    return Promise.all(
      agents.map(async (a) => {
        const adapter = this.connections.adapters.get(a.id);
        const saved = this.saved(a.id);
        let limits = saved?.limits ?? null;
        let checkedAt = saved?.checked_at ?? null;
        let error = false;
        if (adapter?.limits) {
          const age = checkedAt ? now.getTime() - Date.parse(checkedAt) : NaN;
          const freshLimit = refresh ? 10000 : 60000;
          const asked =
            this.inflight.has(a.id) ||
            !(Number.isFinite(age) && age < freshLimit);
          if (asked) {
            const found = await this.ask(a.id);
            if (found) {
              const stored = this.store(a.id, found);
              limits = stored.limits;
              checkedAt = stored.checked_at;
            } else error = true;
          }
        }
        return {
          agent_id: a.id,
          name: a.name,
          limits,
          source:
            adapter?.limits?.source ??
            (saved && a.id === "claude" ? "Claude Code, during a task" : null),
          checked_at: checkedAt,
          can_read: !!adapter?.limits,
          error,
          counted: {
            today: this.count(a.id, since.today),
            week: this.count(a.id, since.week),
            month: this.count(a.id, since.month),
          },
        };
      }),
    );
  }

  /** Concurrent asks for one agent share a single run of its program. */
  private ask(agentId: string): Promise<AgentLimits | null> {
    const going = this.inflight.get(agentId);
    if (going) return going;
    const pending = this.readLimits(agentId).catch(() => null);
    this.inflight.set(agentId, pending);
    void pending.finally(() => {
      if (this.inflight.get(agentId) === pending) this.inflight.delete(agentId);
    });
    return pending;
  }

  private async readLimits(agentId: string): Promise<AgentLimits | null> {
    let adapter: CliAdapter;
    let path: string;
    try {
      ({ adapter, path } = await this.connections.invocation(agentId));
    } catch {
      return null;
    }
    const def = adapter?.limits;
    if (!def) return null;
    let env: Record<string, string>;
    try {
      env = await this.env();
    } catch {
      return null;
    }
    return new Promise<AgentLimits | null>((resolve) => {
      let child;
      try {
        const invocation = executableInvocation(path, def.args);
        child = spawn(invocation.executable, invocation.args, {
          cwd: homedir(),
          env,
          shell: false,
          stdio: ["pipe", "pipe", "ignore"],
          detached: process.platform !== "win32",
          windowsHide: true,
          windowsVerbatimArguments: invocation.windowsVerbatimArguments,
        });
      } catch {
        resolve(null);
        return;
      }
      // Without a listener a failed start would crash the runner.
      child.on("error", () => {});
      if (!child.pid) {
        resolve(null);
        return;
      }
      const pid = child.pid;
      let settled = false;
      let exited = false;
      let output = "";
      let pending = "";
      const decoder = new StringDecoder("utf8");
      let killTimer: ReturnType<typeof setTimeout> | undefined;
      const killTree = () => {
        if (process.platform === "win32") {
          try {
            const task = spawn(
              `${process.env.SystemRoot ?? "C:\\Windows"}\\System32\\taskkill.exe`,
              ["/PID", String(pid), "/T", "/F"],
              { windowsHide: true, stdio: "ignore" },
            );
            task.on("error", () => {});
          } catch {}
          return;
        }
        try {
          process.kill(-pid, "SIGTERM");
        } catch {
          try {
            child.kill();
          } catch {}
        }
      };
      const finish = (found: AgentLimits | null) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        try {
          child.stdin?.end();
        } catch {}
        killTree();
        killTimer ??= setTimeout(() => {
          if (!exited && process.platform !== "win32")
            try {
              process.kill(-pid, "SIGKILL");
            } catch {}
        }, 500);
        killTimer.unref();
        resolve(found);
      };
      const timer = setTimeout(() => finish(null), this.timeoutMs);
      timer.unref();
      const tryParse = (text: string): AgentLimits | null => {
        try {
          return def.parse(text);
        } catch {
          return null;
        }
      };
      const feed = (text: string) => {
        if (output.length < OUTPUT_LIMIT)
          output = (output + text).slice(0, OUTPUT_LIMIT);
        pending += text;
        let i: number;
        while ((i = pending.indexOf("\n")) >= 0) {
          const line = pending.slice(0, i).replace(/\r$/, "");
          pending = pending.slice(i + 1);
          const found = tryParse(line);
          if (found) {
            finish(found);
            return;
          }
        }
      };
      child.stdout?.on("data", (chunk: Buffer) => {
        if (!settled) feed(decoder.write(chunk));
      });
      child.stdin?.on("error", () => {});
      if (def.stdin) {
        try {
          child.stdin?.write(def.stdin);
        } catch {}
      } else {
        try {
          child.stdin?.end();
        } catch {}
      }
      child.once("error", () => {
        exited = true;
        finish(null);
      });
      child.once("close", () => {
        exited = true;
        clearTimeout(killTimer);
        if (settled) return;
        const rest = decoder.end();
        if (rest) feed(rest);
        if (settled) return;
        const last = pending.replace(/\r$/, "");
        pending = "";
        const found = (last ? tryParse(last) : null) ?? tryParse(output);
        finish(found);
      });
    });
  }
}

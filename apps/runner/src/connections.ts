import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir, homedir } from "node:os";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import type { DatabaseSync } from "node:sqlite";
import type {
  AgentFailure,
  AgentModel,
  AgentRunRequest,
  CliAdapter,
} from "@the-hive/api-contracts";
import { codex } from "@the-hive/codex-cli";
import { claude } from "@the-hive/claude-code";
import { muse } from "@the-hive/muse-code";
import { antigravity } from "@the-hive/antigravity";
import { startProcess } from "@the-hive/terminal";
import { redact } from "@the-hive/security";
import { listAgents, type AgentInfo } from "./agents.ts";
import { fail } from "./common.ts";
import type { Terminals } from "./terminals.ts";

export function createLineReader(onLine: (line: string) => void) {
  let pending = "";
  let dropping = false;
  return (chunk: string) => {
    for (const part of chunk.split(/(?<=\n)/)) {
      if (dropping) {
        if (part.endsWith("\n")) dropping = false;
        continue;
      }
      pending += part;
      if (pending.length > 4 * 1024 * 1024) {
        pending = "";
        dropping = !part.endsWith("\n");
      } else if (pending.endsWith("\n")) {
        onLine(pending.slice(0, -1).replace(/\r$/, ""));
        pending = "";
      }
    }
  };
}

/**
 * Starts an adapter's program for a task. An adapter that reads its prompt from
 * a file gets one that only this user can read, gone after `dispose`.
 */
export async function prepareInvocation(
  adapter: CliAdapter,
  request: AgentRunRequest,
) {
  if (!adapter.promptFile)
    return { ...adapter.buildInvocation(request), dispose: async () => {} };
  const dir = await mkdtemp(join(tmpdir(), "hive-prompt-"));
  const file = join(dir, "prompt.txt");
  await writeFile(file, request.prompt, { mode: 0o600 });
  return {
    ...adapter.buildInvocation({ ...request, prompt_file: file }),
    dispose: () => rm(dir, { recursive: true, force: true }),
  };
}

type TestState = {
  done: boolean;
  ok: boolean;
  text: string;
  failure: AgentFailure | null;
};
export class Connections {
  readonly adapters = new Map<string, CliAdapter>([
    [codex.id, codex],
    [claude.id, claude],
    [muse.id, muse],
    [antigravity.id, antigravity],
  ]);
  private modelLists = new Map<string, Promise<AgentModel[]>>();
  private tests = new Map<
    string,
    { agentId: string; state: TestState; cancel?: (() => void) | undefined }
  >();
  private options: {
    db: DatabaseSync;
    getAgents: (rescan: boolean) => Promise<AgentInfo[]>;
    env: () => Promise<Record<string, string>>;
    terminals: Terminals;
  };
  constructor(options: {
    db: DatabaseSync;
    getAgents: (rescan: boolean) => Promise<AgentInfo[]>;
    env: () => Promise<Record<string, string>>;
    terminals: Terminals;
  }) {
    this.options = options;
  }
  private adapter(id: string) {
    const a = this.adapters.get(id);
    if (!a) throw fail("NOT_SUPPORTED", "Agent is not supported");
    return a;
  }
  private async agent(id: string, rescan = false) {
    const row = (await this.options.getAgents(rescan)).find((x) => x.id === id);
    if (!row) throw fail("NOT_FOUND", "Agent not found");
    if (!row.installed || !row.path)
      throw fail("NOT_INSTALLED", "Agent is not installed");
    return row;
  }
  /** Asks a program once until the next rescan: the list is read every second. */
  private models(id: string, path: string): Promise<AgentModel[]> {
    const { modelList, models } = this.adapter(id);
    if (!modelList) return Promise.resolve(models);
    let found = this.modelLists.get(id);
    if (!found) {
      found = (async () => {
        let output = "";
        const result = await startProcess({
          executable: path,
          args: modelList.args,
          cwd: homedir(),
          env: await this.options.env(),
          timeLimitMs: 10000,
          silenceLimitMs: 10000,
          onOutput: (s, stream) => {
            if (stream === "stdout" && output.length < 65536) output += s;
          },
        }).done;
        const parsed = result.exit_code === 0 ? modelList.parse(output) : [];
        return parsed.length ? parsed : models;
      })().catch(() => models);
      this.modelLists.set(id, found);
    }
    return found;
  }
  async list(rescan: boolean) {
    if (rescan) this.modelLists.clear();
    const rows = await this.options.getAgents(rescan);
    const saved = new Map(
      (
        this.options.db
          .prepare(
            "SELECT agent_id,connected_at,signed_in FROM agent_connections",
          )
          .all() as Array<{
          agent_id: string;
          connected_at: string;
          signed_in: number | null;
        }>
      ).map((x) => [x.agent_id, x]),
    );
    return Promise.all(
      rows.map(async (a) => {
        const c = saved.get(a.id);
        const supported = this.adapters.has(a.id);
        return {
          ...a,
          supported,
          state: !a.installed
            ? "not_installed"
            : !supported
              ? "not_supported"
              : !c
                ? "not_connected"
                : c.signed_in !== 1
                  ? "signed_out"
                  : "connected",
          install_command:
            !a.installed && supported
              ? this.adapters.get(a.id)!.install[
                  process.platform === "win32" ? "windows" : "macos"
                ]
              : null,
          connected_at: c?.connected_at ?? null,
          models:
            supported && c?.signed_in === 1 && a.path
              ? await this.models(a.id, a.path)
              : (this.adapters.get(a.id)?.models ?? []),
          efforts: this.adapters.get(a.id)?.efforts ?? [],
        };
      }),
    );
  }
  async checkChoice(
    agentId: string,
    model: string | null,
    effort: string | null,
  ) {
    if (model === null && effort === null) return;
    const a = this.adapter(agentId);
    const chosen =
      model === null
        ? undefined
        : (await this.models(agentId, (await this.agent(agentId)).path!)).find(
            (m) => m.id === model,
          );
    if (model !== null && !chosen)
      throw fail("INVALID_REQUEST", "This agent does not have that model");
    if (effort !== null && !(chosen?.efforts ?? a.efforts).includes(effort))
      throw fail("INVALID_REQUEST", "This agent does not have that effort");
  }
  invocation(agentId: string) {
    const adapter = this.adapter(agentId);
    return this.agent(agentId).then((a) => ({ adapter, path: a.path! }));
  }
  async check(agentId: string) {
    const adapter = this.adapter(agentId);
    let row: AgentInfo | undefined;
    try {
      row = (await this.options.getAgents(false)).find((x) => x.id === agentId);
    } catch {}
    if (!row) throw fail("NOT_FOUND", "Agent not found");
    if (!row.installed || !row.path)
      return { installed: false, signed_in: false };
    let output = "";
    const proc = startProcess({
      executable: row.path,
      args: adapter.statusArgs,
      cwd: homedir(),
      env: await this.options.env(),
      timeLimitMs: 10000,
      silenceLimitMs: 10000,
      onOutput: (s, stream) => {
        if (stream === "stdout" && output.length < 65536) output += s;
      },
    });
    const result = await proc.done;
    const signed = adapter.signedIn({
      exit_code: result.exit_code,
      stdout: output,
    });
    this.options.db
      .prepare(
        "UPDATE agent_connections SET checked_at=?,signed_in=? WHERE agent_id=?",
      )
      .run(new Date().toISOString(), signed ? 1 : 0, agentId);
    return { installed: true, signed_in: signed };
  }
  async signIn(agentId: string, cols: number, rows: number) {
    const a = this.adapter(agentId);
    const agent = await this.agent(agentId);
    return this.options.terminals.openAgent(
      agentId,
      agent.path!,
      a.signInArgs,
      await this.options.env(),
      cols,
      rows,
    );
  }
  async test(agentId: string) {
    const a = this.adapter(agentId);
    const agent = await this.agent(agentId);
    if (
      [...this.tests.values()].some(
        (t) => t.agentId === agentId && !t.state.done,
      )
    )
      throw fail("RUN_ACTIVE", "A test is already running");
    const testId = randomUUID();
    for (const [id, previous] of this.tests)
      if (previous.agentId === agentId) this.tests.delete(id);
    const state: TestState = {
      done: false,
      ok: false,
      text: "",
      failure: null,
    };
    const item = {
      agentId,
      state,
      cancel: undefined as (() => void) | undefined,
    };
    this.tests.set(testId, item);
    void (async () => {
      let dir = "";
      let dispose = async () => {};
      try {
        dir = await mkdtemp(join(tmpdir(), "hive-agent-test-"));
        const inv = await prepareInvocation(a, {
          prompt: "Reply with one short sentence that says you are ready.",
          access: "read",
          cwd: dir,
          mcp_config: null,
        });
        dispose = inv.dispose;
        let last = "";
        let failure: AgentFailure | undefined;
        const line = createLineReader((raw) => {
          for (const parsed of a.parseLine(raw)) {
            if (parsed.type === "message" || parsed.type === "result")
              last = parsed.text;
            if (parsed.type === "failed" && !failure) {
              failure = parsed.reason;
              last = parsed.text;
            }
          }
        });
        const proc = startProcess({
          executable: agent.path!,
          args: inv.args,
          cwd: dir,
          env: await this.options.env(),
          stdin: inv.stdin,
          timeLimitMs: 90000,
          silenceLimitMs: 90000,
          onOutput: (s, stream) => {
            if (stream === "stdout") line(s);
          },
        });
        item.cancel = proc.cancel;
        const result = await proc.done;
        line("\n");
        state.ok = result.exit_code === 0 && !failure;
        state.text = redact(last).slice(-1000);
        state.failure = state.ok ? null : (failure ?? "other");
      } catch {
        state.failure = "other";
      } finally {
        await dispose();
        if (dir) await rm(dir, { recursive: true, force: true });
        state.done = true;
        item.cancel = undefined;
      }
    })();
    return { testId };
  }
  testResult(testId: string) {
    const t = this.tests.get(testId);
    if (!t) throw fail("NOT_FOUND", "Test not found");
    return { testId, ...t.state };
  }
  async connect(agentId: string, acknowledged: boolean) {
    if (!acknowledged)
      throw fail("ACK_REQUIRED", "Acknowledgement is required");
    this.adapter(agentId);
    await this.agent(agentId);
    if (!(await this.check(agentId)).signed_in)
      throw fail("SIGNED_OUT", "Sign in to this agent first");
    const now = new Date().toISOString();
    this.options.db
      .prepare(
        "INSERT INTO agent_connections(agent_id,acknowledged_at,connected_at,checked_at,signed_in) VALUES(?,?,?,?,1) ON CONFLICT(agent_id) DO UPDATE SET acknowledged_at=excluded.acknowledged_at,connected_at=excluded.connected_at,checked_at=excluded.checked_at,signed_in=1",
      )
      .run(agentId, now, now, now);
    return (await this.list(false)).find((x) => x.id === agentId);
  }
  disconnect(agentId: string) {
    this.adapter(agentId);
    if (
      !this.options.db
        .prepare("SELECT 1 FROM agent_connections WHERE agent_id=?")
        .get(agentId)
    )
      throw fail("NOT_CONNECTED", "Agent is not connected");
    if (
      this.options.db
        .prepare("SELECT 1 FROM runs WHERE agent_id=? AND ended_at IS NULL")
        .get(agentId)
    )
      throw fail("RUN_ACTIVE", "Agent has an active run");
    this.options.db
      .prepare("DELETE FROM agent_connections WHERE agent_id=?")
      .run(agentId);
    return this.list(false).then((x) => x.find((a) => a.id === agentId));
  }
  markSignedOut(agentId: string) {
    this.options.db
      .prepare("UPDATE agent_connections SET signed_in=0 WHERE agent_id=?")
      .run(agentId);
  }
  isConnected(agentId: string) {
    return !!this.options.db
      .prepare(
        "SELECT 1 FROM agent_connections WHERE agent_id=? AND signed_in=1",
      )
      .get(agentId);
  }
  async shutdown() {
    for (const t of this.tests.values()) if (!t.state.done) t.cancel?.();
    await Promise.all(
      [...this.tests.values()].map(async (t) => {
        while (!t.state.done) await new Promise((r) => setTimeout(r, 10));
      }),
    );
  }
}

import { useEffect, useRef, useState } from "react";
import { call, errorMessage, type Agent, type Run } from "./api";
import { Stage } from "./Stage";
import type { Project } from "./types";
const active = (s: string) =>
  ["QUEUED", "PREPARING_WORKSPACE", "RUNNING"].includes(s);
const clean = (s: string) => s.replace(/\x1b\[[0-?]*[ -/]*[@-~]/g, "");
const names: Record<string, string> = {
  QUEUED: "Waiting",
  PREPARING_WORKSPACE: "Making a copy",
  RUNNING: "Running",
  COMPLETED: "Done",
  FAILED: "Failed",
  CANCELLED: "Stopped",
  BLOCKED: "Blocked",
};
export const failures: Record<string, string> = {
  signed_out: "Signed out. Connect it again in Agent Manager.",
  limit_reached: "The plan limit is reached.",
  overloaded: "The provider is busy. Try again later.",
  network: "No connection to the provider.",
  other: "The agent stopped with an error. See the log.",
};
export function Tasks({
  projects,
  navigate,
}: {
  projects: Project[];
  navigate: (area: string, projectId?: string, worktreeId?: string) => void;
}) {
  const [agents, setAgents] = useState<Agent[]>([]),
    [runs, setRuns] = useState<Run[]>([]),
    [mode, setMode] = useState<"agent" | "command">("command"),
    [selected, setSelected] = useState(""),
    [project, setProject] = useState(projects[0]?.id || ""),
    [command, setCommand] = useState(""),
    [prompt, setPrompt] = useState(""),
    [agentId, setAgentId] = useState(""),
    [isolated, setIsolated] = useState(false),
    [delegate, setDelegate] = useState(false),
    [log, setLog] = useState(""),
    [error, setError] = useState(""),
    [now, setNow] = useState(Date.now());
  const [starting, setStarting] = useState(false);
  const p = projects.find((x) => x.id === project),
    connected = agents.filter((a) => a.state === "connected"),
    agent = agents.find((a) => a.id === agentId);
  const logRef = useRef<HTMLPreElement>(null),
    stick = useRef(true);
  async function refresh() {
    try {
      setRuns(await call<Run[]>("runs.list", {}));
      setAgents(await call<Agent[]>("agents.list", { rescan: false }));
    } catch (e) {
      setError(errorMessage(e));
    }
  }
  useEffect(() => {
    void refresh();
    const t = setInterval(() => void refresh(), 1200),
      n = setInterval(() => setNow(Date.now()), 1000);
    return () => {
      clearInterval(t);
      clearInterval(n);
    };
  }, []);
  useEffect(() => {
    if (connected.length) {
      setMode("agent");
      setAgentId((v) =>
        connected.some((a) => a.id === v) ? v : connected[0].id,
      );
    }
  }, [connected.map((a) => a.id).join("|")]);
  const run = runs.find((x) => x.id === selected);
  useEffect(() => {
    if (!run) {
      setLog("");
      return;
    }
    let live = true,
      after = 0;
    setLog("");
    const poll = async () => {
      while (live) {
        try {
          const x = await call<{ data: string; next: number; size: number }>(
            "runs.log",
            { runId: run.id, after },
          );
          if (!live) return;
          after = x.next;
          setLog((v) => v + x.data);
          if (!active(run.status) && after >= x.size) return;
          if (after >= x.size) await new Promise((r) => setTimeout(r, 800));
        } catch (e) {
          setError(errorMessage(e));
          return;
        }
      }
    };
    void poll();
    return () => {
      live = false;
    };
  }, [selected, run?.status]);
  useEffect(() => {
    if (logRef.current && stick.current)
      logRef.current.scrollTop = logRef.current.scrollHeight;
  }, [log]);
  async function startAgent(r?: Run) {
    if (starting) return;
    setStarting(true);
    const id = r?.agent_id || agentId,
      task = r?.command || prompt;
    try {
      const next = await call<Run>("tasks.start", {
        projectId: r?.project_id || project,
        agentId: id,
        prompt: task,
        access: r?.access || (isolated ? "edit" : "read"),
        mayDelegate: r?.may_delegate ?? delegate,
      });
      setRuns((v) => [next, ...v]);
      setSelected(next.id);
      setPrompt("");
      setError("");
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setStarting(false);
    }
  }
  async function startCommand() {
    try {
      const next = await call<Run>("runs.start", {
        projectId: project,
        command,
        isolated,
      });
      setRuns((v) => [next, ...v]);
      setSelected(next.id);
      setCommand("");
    } catch (e) {
      setError(errorMessage(e));
    }
  }
  function elapsed(r: Run) {
    if (!r.started_at) return "";
    return `${Math.floor((now - Date.parse(r.started_at)) / 60000)}m`;
  }
  const rowRun = (r: Run) => {
    const lead = r.parent_run_id
      ? runs.find((v) => v.id === r.parent_run_id)
      : null;
    return (
      <button
        key={r.id}
        className={lead ? "worker-row" : ""}
        aria-pressed={selected === r.id}
        onClick={() => setSelected(r.id)}
      >
        <i
          className={`dot ${active(r.status) ? "busy" : r.status === "COMPLETED" ? "good" : r.status === "FAILED" ? "bad" : ""}`}
        />
        <b>{agents.find((a) => a.id === r.agent_id)?.name || "Command"}</b>
        <code>{r.command.split("\n")[0]}</code>
        <time>{elapsed(r)}</time>
        <span>{names[r.status] || r.status}</span>
      </button>
    );
  };
  return (
    <div className="area-page wide">
      <form
        className="task-form pane"
        onSubmit={(e) => {
          e.preventDefault();
          if (mode === "agent") void startAgent();
          else void startCommand();
        }}
      >
        <fieldset className="mode-switch">
          <legend className="sr-only">Run mode</legend>
          <label>
            <input
              type="radio"
              checked={mode === "agent"}
              onChange={() => setMode("agent")}
            />
            Ask an agent
          </label>
          <label>
            <input
              type="radio"
              checked={mode === "command"}
              onChange={() => setMode("command")}
            />
            Run a command
          </label>
        </fieldset>
        <label>
          Project
          <select
            value={project}
            onChange={(e) => {
              setProject(e.target.value);
              setIsolated(
                projects.find((x) => x.id === e.target.value)?.git ?? false,
              );
            }}
          >
            {projects.map((x) => (
              <option key={x.id} value={x.id}>
                {x.name}
              </option>
            ))}
          </select>
        </label>
        {mode === "agent" ? (
          <>
            {connected.length === 0 ? (
              <p>
                No agents connected.{" "}
                <button
                  type="button"
                  className="btn"
                  onClick={() => navigate("Agent Manager")}
                >
                  Go to Agent Manager
                </button>
              </p>
            ) : (
              <>
                <label>
                  Agent
                  <select
                    value={agentId}
                    onChange={(e) => setAgentId(e.target.value)}
                  >
                    {connected.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.name}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="grow">
                  Task
                  <textarea
                    className="field task-prompt"
                    value={prompt}
                    onChange={(e) => setPrompt(e.target.value)}
                    placeholder="Describe the task"
                    required
                    onKeyDown={(e) => {
                      if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
                        e.preventDefault();
                        if (prompt.trim()) void startAgent();
                      }
                    }}
                  />
                </label>
                <button
                  className="btn primary"
                  disabled={starting || !p || !agent || !prompt.trim()}
                >
                  Start task
                </button>
                <div className="task-copy">
                  <label className="check-line">
                    <input
                      type="checkbox"
                      checked={isolated}
                      disabled={!p?.git}
                      onChange={(e) => setIsolated(e.target.checked)}
                    />
                    May change files, in a separate copy
                  </label>
                  {agent?.id.toLowerCase().includes("claude") &&
                    connected.some((a) => a.id !== agentId) && (
                      <label className="check-line">
                        <input
                          type="checkbox"
                          checked={delegate}
                          onChange={(e) => setDelegate(e.target.checked)}
                        />
                        May hand work to your other agents
                      </label>
                    )}
                  {!p?.git && (
                    <span className="muted">
                      A Git repository with a commit is needed to allow file
                      changes.
                    </span>
                  )}
                </div>
              </>
            )}
          </>
        ) : (
          <>
            <label className="grow">
              Command
              <input
                className="field mono"
                value={command}
                onChange={(e) => setCommand(e.target.value)}
                placeholder="npm test"
                required
              />
            </label>
            <button className="btn primary" disabled={!p || !command.trim()}>
              Run
            </button>
            <label className="check-line">
              <input
                type="checkbox"
                checked={isolated}
                disabled={!p?.git}
                onChange={(e) => setIsolated(e.target.checked)}
              />
              Run in a separate copy
            </label>
          </>
        )}
      </form>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {runs.length === 0 ? (
        <Stage scene="Task Queue">
          <h2>Nothing has run yet</h2>
          <p>Runs and their logs show up here.</p>
        </Stage>
      ) : (
        <div className="split">
          <div className="rows pane" aria-label="Runs">
            {runs
              .filter(
                (r) =>
                  !r.parent_run_id ||
                  !runs.some((parent) => parent.id === r.parent_run_id),
              )
              .map((r) => (
                <>
                  {rowRun(r)}
                  {runs.filter((w) => w.parent_run_id === r.id).map(rowRun)}
                </>
              ))}
          </div>
          {run ? (
            <section className="run-detail">
              {run.summary && (
                <section className="run-summary">
                  <h3>Summary</h3>
                  <p>{run.summary}</p>
                </section>
              )}
              {run.input_tokens != null && (
                <p className="muted">
                  Seen by The Hive · {run.input_tokens.toLocaleString()} tokens
                  in, {run.output_tokens?.toLocaleString() || "0"} out
                </p>
              )}
              {run.failure && (
                <p className="error">
                  {failures[run.failure] || failures.other}
                </p>
              )}
              <div className="actions">
                {active(run.status) && (
                  <button
                    className="btn danger"
                    onClick={() =>
                      void call("runs.cancel", { runId: run.id }).then(refresh)
                    }
                  >
                    Stop
                  </button>
                )}
                {run.agent_id &&
                  !run.parent_run_id &&
                  !run.command_redacted && (
                    <button
                      className="btn"
                      onClick={() => void startAgent(run)}
                    >
                      Run again
                    </button>
                  )}
                {run.worktree_id && (
                  <button
                    className="btn"
                    onClick={() =>
                      navigate(
                        "Git and Diff",
                        run.project_id,
                        run.worktree_id || undefined,
                      )
                    }
                  >
                    View changes
                  </button>
                )}
                <button
                  className="btn"
                  onClick={() => void navigator.clipboard.writeText(clean(log))}
                >
                  Copy log
                </button>
              </div>
              <pre
                className="run-log mono"
                ref={logRef}
                role="log"
                aria-label="Run log"
                tabIndex={0}
                onScroll={(e) => {
                  const el = e.currentTarget;
                  stick.current =
                    el.scrollHeight - el.scrollTop - el.clientHeight < 24;
                }}
              >
                {clean(log) ||
                  (active(run.status) ? "Waiting for output" : "No output")}
              </pre>
            </section>
          ) : (
            <p className="nothing muted">Pick a run to see its log.</p>
          )}
        </div>
      )}
    </div>
  );
}

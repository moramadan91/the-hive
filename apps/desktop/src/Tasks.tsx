import { Fragment, useEffect, useRef, useState } from "react";
import {
  call,
  errorMessage,
  type Agent,
  type Run,
  type RemoteStatus,
} from "./api";
import { Mic } from "./Mic";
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
const efforts: Record<string, string> = {
  none: "None",
  minimal: "Minimal",
  low: "Low",
  medium: "Medium",
  high: "High",
  xhigh: "Extra high",
  max: "Max",
  ultra: "Ultra",
};
/** The last choice for each agent, kept on this computer. */
type Choice = { model: string; effort: string };
function savedChoices(): Record<string, Choice> {
  try {
    return JSON.parse(localStorage.getItem("the-hive.models") || "{}") || {};
  } catch {
    return {};
  }
}
const statusOf = (r: Run) =>
  r.reason === "device_restarted"
    ? "Stopped because The Hive closed"
    : names[r.status];
function elapsed(r: Run, now: number) {
  if (!r.started_at) return "";
  const end = r.ended_at ? Date.parse(r.ended_at) : now;
  const s = Math.max(0, Math.floor((end - Date.parse(r.started_at)) / 1000));
  return `${Math.floor(s / 60)}m ${s % 60}s`;
}
export function Tasks({
  projects,
  navigate,
}: {
  projects: Project[];
  navigate: (area: string, projectId?: string, worktreeId?: string) => void;
}) {
  const [runs, setRuns] = useState<Run[]>([]),
    [remoteNames, setRemoteNames] = useState<Record<string, string>>({}),
    [agents, setAgents] = useState<Agent[]>([]),
    [mode, setMode] = useState<"agent" | "command">("command"),
    [agentId, setAgentId] = useState(""),
    [choices, setChoices] = useState(savedChoices),
    [prompt, setPrompt] = useState(""),
    [mayEdit, setMayEdit] = useState(false),
    [delegate, setDelegate] = useState(false),
    [starting, setStarting] = useState(false),
    [selected, setSelected] = useState(""),
    [project, setProject] = useState(projects[0]?.id || ""),
    [command, setCommand] = useState(""),
    [isolated, setIsolated] = useState(true),
    [log, setLog] = useState(""),
    [error, setError] = useState(""),
    [actionError, setActionError] = useState<Record<string, string>>({}),
    [now, setNow] = useState(Date.now());
  const p = projects.find((x) => x.id === project),
    connected = agents.filter((a) => a.state === "connected"),
    agent = connected.find((a) => a.id === agentId),
    // A saved choice that the agent no longer offers falls back to its own.
    model = agent?.models.some((m) => m.id === choices[agentId]?.model)
      ? choices[agentId].model
      : "",
    modelEfforts =
      agent?.models.find((m) => m.id === model)?.efforts ??
      agent?.efforts ??
      [],
    effort = modelEfforts.includes(choices[agentId]?.effort)
      ? choices[agentId].effort
      : "",
    // Only Claude Code can hand work on, and only to another connected agent.
    canDelegate = agentId === "claude" && connected.length > 1;
  const fail = (action: string, e: unknown) =>
    setActionError((old) => ({ ...old, [action]: errorMessage(e) }));
  const succeed = (action: string) =>
    setActionError((old) => ({ ...old, [action]: "" }));
  const logRef = useRef<HTMLPreElement>(null),
    stickLog = useRef(true),
    requestChain = useRef(Promise.resolve()),
    mounted = useRef(true);
  function serialized<T>(method: string, fields: Record<string, unknown>) {
    const next = requestChain.current.then(() => call<T>(method, fields));
    requestChain.current = next.then(
      () => undefined,
      () => undefined,
    );
    return next;
  }
  async function refresh() {
    try {
      const next = await serialized<Run[]>("runs.list", {});
      if (mounted.current) setRuns(next);
      try {
        const remote = await serialized<RemoteStatus>("remote.status", {});
        if (mounted.current)
          setRemoteNames(
            Object.fromEntries(
              remote.phones.map((phone) => [phone.id, phone.name]),
            ),
          );
      } catch {}
      const list = await serialized<Agent[]>("agents.list", { rescan: false });
      if (mounted.current) setAgents(list);
    } catch (e) {
      setError(errorMessage(e));
    }
  }
  useEffect(() => {
    mounted.current = true;
    void refresh();
    const t = setInterval(() => void refresh(), 1000);
    const clock = setInterval(() => setNow(Date.now()), 1000);
    return () => {
      clearInterval(t);
      clearInterval(clock);
      mounted.current = false;
    };
  }, []);
  useEffect(() => {
    if (!connected.length) return;
    setMode("agent");
    setAgentId((old) =>
      connected.some((a) => a.id === old) ? old : connected[0].id,
    );
  }, [connected.map((a) => a.id).join("|")]);
  useEffect(() => {
    const run = runs.find((x) => x.id === selected);
    if (!run) return;
    let keep = true;
    setLog("");
    let after = 0;
    const target = run;
    async function poll() {
      while (keep) {
        try {
          const x = await serialized<{
            data: string;
            next: number;
            size: number;
          }>("runs.log", {
            runId: target.id,
            after,
          });
          if (!keep) break;
          after = x.next;
          setLog((old) => {
            const next = old + x.data;
            return next.length > 2 * 1024 * 1024
              ? next.slice(-2 * 1024 * 1024)
              : next;
          });
          if (!active(target.status) && after >= x.size) break;
          if (after >= x.size) await new Promise((r) => setTimeout(r, 1000));
        } catch (e) {
          setError(errorMessage(e));
          break;
        }
      }
    }
    void poll();
    return () => {
      keep = false;
    };
  }, [selected, runs.find((x) => x.id === selected)?.status]);
  useEffect(() => {
    const el = logRef.current;
    if (el && stickLog.current) el.scrollTop = el.scrollHeight;
  }, [log]);
  // The list can arrive after this page, and a project can be removed.
  useEffect(() => {
    if (!projects.some((x) => x.id === project))
      setProject(projects[0]?.id || "");
  }, [projects, project]);
  function choose(next: Partial<Choice>) {
    const all = { ...choices, [agentId]: { model, effort, ...next } };
    setChoices(all);
    try {
      localStorage.setItem("the-hive.models", JSON.stringify(all));
    } catch {}
  }
  async function start(cmd = command, action = "run") {
    try {
      const r = await call<Run>("runs.start", {
        projectId: project,
        command: cmd,
        isolated: isolated && !!p?.git,
      });
      setRuns((old) => [r, ...old]);
      setSelected(r.id);
      setCommand("");
      setError("");
      succeed(action);
    } catch (e) {
      fail(action, e);
    }
  }
  async function startAgent(again?: Run) {
    if (starting) return;
    const action = again ? "detail" : "run";
    setStarting(true);
    try {
      const r = await call<Run>("tasks.start", {
        projectId: again?.project_id ?? project,
        agentId: again?.agent_id ?? agentId,
        prompt: again?.command ?? prompt,
        access: again?.access ?? (mayEdit && p?.git ? "edit" : "read"),
        mayDelegate: again?.may_delegate ?? (delegate && canDelegate),
        model: again ? again.model : model || null,
        effort: again ? again.effort : effort || null,
      });
      setRuns((old) => [r, ...old]);
      setSelected(r.id);
      if (!again) setPrompt("");
      succeed(action);
    } catch (e) {
      fail(action, e);
    } finally {
      setStarting(false);
    }
  }
  const agentName = (r: Run) =>
    agents.find((a) => a.id === r.agent_id)?.name || r.agent_id;
  /** For example "Opus, High effort". Empty when nothing was chosen. */
  const choiceOf = (r: Run) =>
    [
      r.model &&
        (agents
          .find((a) => a.id === r.agent_id)
          ?.models.find((m) => m.id === r.model)?.name ??
          r.model),
      r.effort && `${efforts[r.effort] ?? r.effort} effort`,
    ]
      .filter(Boolean)
      .join(", ");
  const projectName = (r: Run) =>
    projects.find((x) => x.id === r.project_id)?.name;
  const row = (r: Run, worker = false) => (
    <button
      aria-pressed={selected === r.id}
      className={worker ? "worker-row" : undefined}
      onClick={() => setSelected(r.id)}
    >
      <i
        className={`dot ${active(r.status) ? "busy" : r.status === "COMPLETED" ? "good" : r.status === "FAILED" ? "bad" : ""}`}
      />
      {r.agent_id ? (
        <b>{r.command.split("\n")[0]}</b>
      ) : (
        <code>{r.command}</code>
      )}
      <time>{elapsed(r, now)}</time>
      <span>
        {statusOf(r)}
        {r.exit_code && !r.agent_id ? `, exit ${r.exit_code}` : ""}
      </span>
      <span>
        {r.remote_device_id
          ? `From ${remoteNames[r.remote_device_id] || "a phone"}`
          : r.agent_id
            ? agentName(r)
            : projectName(r)}
      </span>
    </button>
  );
  const run = runs.find((x) => x.id === selected);
  function report() {
    if (!run) return;
    const lines = clean(log).trimEnd().split("\n").slice(-200).join("\n");
    void navigator.clipboard
      .writeText(
        `# Run report\n\n- ${run.agent_id ? `Agent: ${agentName(run)}${choiceOf(run) && `, ${choiceOf(run)}`}\n- Task: ${run.command}` : `Command: \`${run.command}\``}\n- Project: ${projects.find((x) => x.id === run.project_id)?.name || run.project_id}\n- Status: ${statusOf(run)}\n- Created: ${run.created_at}\n- Started: ${run.started_at || "Not started"}\n- Ended: ${run.ended_at || "Still running"}\n- Exit code: ${run.exit_code ?? "—"}\n- Ran in: ${run.worktree_id ? "a separate copy" : "the project folder"}\n\n## Last log lines\n\n\`\`\`text\n${lines}\n\`\`\``,
      )
      .then(() => succeed("detail"))
      .catch((e) => fail("detail", e));
  }
  return (
    <div className="area-page wide">
      <form
        className="task-form pane"
        onSubmit={(e) => {
          e.preventDefault();
          void (mode === "agent" ? startAgent() : start());
        }}
      >
        <fieldset className="mode-switch">
          <legend className="sr-only">What to run</legend>
          <label>
            <input
              type="radio"
              name="mode"
              checked={mode === "agent"}
              onChange={() => setMode("agent")}
            />
            Ask an agent
          </label>
          <label>
            <input
              type="radio"
              name="mode"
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
        {mode === "command" ? (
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
            <div className="task-copy">
              <label className="check-line">
                <input
                  type="checkbox"
                  checked={isolated}
                  disabled={!p?.git}
                  onChange={(e) => setIsolated(e.target.checked)}
                />
                Run in a separate copy
              </label>
              <p className="muted">
                {!p
                  ? "Add a project first."
                  : !p.git
                    ? "This project has no Git repository, so it cannot use a separate copy."
                    : isolated
                      ? "A Git worktree keeps your folder untouched. Uncommitted changes are not in the copy."
                      : "The command runs in your project folder and can change your files."}
              </p>
            </div>
          </>
        ) : connected.length === 0 ? (
          <div className="task-none">
            <p>No agent is connected yet.</p>
            <button
              type="button"
              className="btn"
              onClick={() => navigate("Agent Manager")}
            >
              Open Agent Manager
            </button>
          </div>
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
            {!!agent?.models.length && (
              <label>
                Model
                <select
                  value={model}
                  onChange={(e) => choose({ model: e.target.value })}
                >
                  <option value="">Default</option>
                  {agent.models.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name}
                    </option>
                  ))}
                </select>
              </label>
            )}
            {!!modelEfforts.length && (
              <label>
                Effort
                <select
                  value={effort}
                  onChange={(e) => choose({ effort: e.target.value })}
                >
                  <option value="">Default</option>
                  {modelEfforts.map((x) => (
                    <option key={x} value={x}>
                      {efforts[x] ?? x}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <div className="task-text">
              <label htmlFor="task-prompt">Task</label>
              <div className="task-box">
                <textarea
                  id="task-prompt"
                  className="field"
                  dir="auto"
                  value={prompt}
                  onChange={(e) => setPrompt(e.target.value)}
                  placeholder="Explain how sign-in works in this project"
                  required
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
                      e.preventDefault();
                      e.currentTarget.form?.requestSubmit();
                    }
                  }}
                />
                <Mic
                  onText={(text) =>
                    setPrompt((old) =>
                      old.trim() ? `${old.trimEnd()} ${text}` : text,
                    )
                  }
                />
              </div>
            </div>
            <div className="task-copy">
              <label className="check-line">
                <input
                  type="checkbox"
                  checked={mayEdit && !!p?.git}
                  disabled={!p?.git}
                  onChange={(e) => setMayEdit(e.target.checked)}
                />
                May change files, in a separate copy
              </label>
              {canDelegate && (
                <label className="check-line">
                  <input
                    type="checkbox"
                    checked={delegate}
                    onChange={(e) => setDelegate(e.target.checked)}
                  />
                  May hand work to your other agents
                </label>
              )}
              {!p && (
                <p className="muted">
                  A task needs a project.{" "}
                  <button
                    type="button"
                    className="btn"
                    onClick={() => navigate("Projects")}
                  >
                    Add a project
                  </button>
                </p>
              )}
              {p && !p.git && (
                <p className="muted">
                  To allow file changes, the project needs a Git repository.
                </p>
              )}
            </div>
            <button
              className="btn primary"
              disabled={starting || !p || !prompt.trim()}
            >
              Start task
            </button>
          </>
        )}
        {actionError.run && (
          <p role="alert" className="error">
            {actionError.run}
          </p>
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
              .filter((r) => !runs.some((lead) => lead.id === r.parent_run_id))
              .map((r) => (
                <Fragment key={r.id}>
                  {row(r)}
                  {runs
                    .filter((w) => w.parent_run_id === r.id)
                    .map((w) => (
                      <Fragment key={w.id}>{row(w, true)}</Fragment>
                    ))}
                </Fragment>
              ))}
          </div>
          {run ? (
            <section className="run-detail">
              {run.agent_id && (
                <div className="run-summary">
                  <h3>Task</h3>
                  <p>{run.command}</p>
                  {run.summary && (
                    <>
                      <h3>Answer</h3>
                      <p>{run.summary}</p>
                    </>
                  )}
                  {run.failure && (
                    <p className="error">
                      {failures[run.failure] || failures.other}
                    </p>
                  )}
                  {choiceOf(run) && <p className="muted">{choiceOf(run)}</p>}
                  {run.input_tokens != null && (
                    <p className="muted">
                      {run.input_tokens.toLocaleString("en")} tokens in,{" "}
                      {(run.output_tokens ?? 0).toLocaleString("en")} out, as
                      reported by {agentName(run)}
                    </p>
                  )}
                </div>
              )}
              <div className="actions">
                {active(run.status) && (
                  <button
                    className="btn danger"
                    onClick={() =>
                      void call<Run>("runs.cancel", { runId: run.id })
                        .then(() => {
                          succeed("detail");
                          return refresh();
                        })
                        .catch((e) => fail("detail", e))
                    }
                  >
                    Stop
                  </button>
                )}
                {!run.command_redacted && !run.parent_run_id && (
                  <button
                    className="btn"
                    disabled={starting}
                    onClick={() =>
                      void (run.agent_id
                        ? startAgent(run)
                        : start(run.command, "detail"))
                    }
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
                <button className="btn" onClick={report}>
                  Copy report
                </button>
                {!active(run.status) && (
                  <button
                    className="btn quiet"
                    onClick={() =>
                      void call("runs.remove", { runId: run.id })
                        .then(() => {
                          succeed("detail");
                          return refresh();
                        })
                        .catch((e) => fail("detail", e))
                    }
                  >
                    Delete
                  </button>
                )}
              </div>
              {run.command_redacted && (
                <p className="muted">
                  Run again is off because the text held a secret, which is not
                  saved.
                </p>
              )}
              {actionError.detail && (
                <p role="alert" className="error">
                  {actionError.detail}
                </p>
              )}
              <pre
                className="run-log mono"
                ref={logRef}
                role="log"
                aria-label="Run log"
                tabIndex={0}
                onScroll={(e) => {
                  const el = e.currentTarget;
                  stickLog.current =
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

import { useEffect, useRef, useState } from "react";
import { call, errorMessage, type Run } from "./api";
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
    [selected, setSelected] = useState(""),
    [project, setProject] = useState(projects[0]?.id || ""),
    [command, setCommand] = useState(""),
    [isolated, setIsolated] = useState(true),
    [log, setLog] = useState(""),
    [error, setError] = useState(""),
    [actionError, setActionError] = useState<Record<string, string>>({}),
    [now, setNow] = useState(Date.now());
  const p = projects.find((x) => x.id === project);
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
  async function start(cmd = command, action = "run") {
    try {
      const r = await call<Run>("runs.start", {
        projectId: project,
        command: cmd,
        isolated,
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
  const run = runs.find((x) => x.id === selected);
  function report() {
    if (!run) return;
    const lines = clean(log).trimEnd().split("\n").slice(-200).join("\n");
    void navigator.clipboard
      .writeText(
        `# Run report\n\n- Command: \`${run.command}\`\n- Project: ${projects.find((x) => x.id === run.project_id)?.name || run.project_id}\n- Status: ${statusOf(run)}\n- Created: ${run.created_at}\n- Started: ${run.started_at || "Not started"}\n- Ended: ${run.ended_at || "Still running"}\n- Exit code: ${run.exit_code ?? "—"}\n- Ran in: ${run.worktree_id ? "a separate copy" : "the project folder"}\n\n## Last log lines\n\n\`\`\`text\n${lines}\n\`\`\``,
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
          void start();
        }}
      >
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
            {runs.map((r) => (
              <button
                aria-pressed={selected === r.id}
                key={r.id}
                onClick={() => setSelected(r.id)}
              >
                <i
                  className={`dot ${active(r.status) ? "busy" : r.status === "COMPLETED" ? "good" : r.status === "FAILED" ? "bad" : ""}`}
                />
                <code>{r.command}</code>
                <time>{elapsed(r, now)}</time>
                <span>
                  {statusOf(r)}
                  {r.exit_code ? `, exit ${r.exit_code}` : ""}
                </span>
                <span>{projects.find((x) => x.id === r.project_id)?.name}</span>
              </button>
            ))}
          </div>
          {run ? (
            <section className="run-detail">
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
                {!run.command_redacted && (
                  <button
                    className="btn"
                    onClick={() => void start(run.command, "detail")}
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
                  Run again is off because the command held a secret, which is
                  not saved.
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

import { useCallback, useEffect, useRef, useState } from "react";
import { call, errorMessage, type Change, type Worktree } from "./api";
import { Stage } from "./Stage";
import type { Project } from "./types";
export function Changes({
  projects,
  initialProject,
  initialTree,
}: {
  projects: Project[];
  initialProject?: string;
  initialTree?: string;
}) {
  const [project, setProject] = useState(
      initialProject || projects[0]?.id || "",
    ),
    [trees, setTrees] = useState<Worktree[]>([]),
    [tree, setTree] = useState(initialTree || ""),
    [files, setFiles] = useState<Change[]>([]),
    [path, setPath] = useState(""),
    [diff, setDiff] = useState(""),
    [actionError, setActionError] = useState<Record<string, string>>({});
  const [error, setError] = useState(""),
    [ask, setAsk] = useState(false),
    [loaded, setLoaded] = useState(false);
  const selected = trees.find((t) => t.id === tree);
  const refreshId = useRef(0);
  const diffId = useRef(0);
  const fail = (action: string, e: unknown) =>
    setActionError((old) => ({ ...old, [action]: errorMessage(e) }));
  const succeed = (action: string) =>
    setActionError((old) => ({ ...old, [action]: "" }));
  const refresh = useCallback(async () => {
    const id = ++refreshId.current;
    try {
      const all = await call<Worktree[]>("worktrees.list");
      if (id !== refreshId.current) return;
      setTrees(all.filter((t) => t.project_id === project));
      const s = await call<{ files: Change[]; truncated: boolean }>(
        "git.status",
        { projectId: project, worktreeId: tree || null },
      );
      if (id !== refreshId.current) return;
      setFiles(s.files);
      setLoaded(true);
      setError("");
    } catch (e) {
      if (id === refreshId.current) setError(errorMessage(e));
    }
  }, [project, tree]);
  useEffect(() => {
    void refresh();
  }, [refresh]);
  useEffect(() => {
    const f = () => void refresh();
    window.addEventListener("focus", f);
    return () => window.removeEventListener("focus", f);
  }, [refresh]);
  useEffect(() => {
    const id = ++diffId.current;
    if (!path) {
      setDiff("");
      return;
    }
    void call<{ text: string; truncated: boolean; binary: boolean }>(
      "git.diff",
      { projectId: project, worktreeId: tree || null, path },
    )
      .then((v) => {
        if (id !== diffId.current) return;
        setDiff(
          v.binary
            ? "Binary file. Diff is not available."
            : v.text + (v.truncated ? "\n\nDiff truncated." : ""),
        );
        setError("");
      })
      .catch((e) => {
        if (id === diffId.current) setError(errorMessage(e));
      });
  }, [project, tree, path]);
  return (
    <div className="area-page wide">
      <div className="page-tools">
        <label>
          Project
          <select
            value={project}
            onChange={(e) => {
              setProject(e.target.value);
              setTree("");
              setPath("");
            }}
          >
            {projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          Where
          <select
            value={tree}
            onChange={(e) => {
              setTree(e.target.value);
              setPath("");
            }}
          >
            <option value="">Project folder</option>
            {trees.map((t) => (
              <option key={t.id} value={t.id}>
                {t.branch}
              </option>
            ))}
          </select>
        </label>
        <button className="btn" onClick={() => void refresh()}>
          Refresh
        </button>
      </div>
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      {selected && (
        <section className="worktree-banner">
          <span>
            Branch <code>{selected.branch}</code>
          </span>
          <button
            className="btn"
            onClick={() =>
              void navigator.clipboard
                .writeText(selected.branch)
                .then(() => succeed("copy"))
                .catch((e) => fail("copy", e))
            }
          >
            Copy branch
          </button>
          <button
            className="btn danger"
            onClick={async () => {
              try {
                await call("worktrees.remove", {
                  worktreeId: selected.id,
                  discard: false,
                });
                setTree("");
                setPath("");
                succeed("copy");
              } catch (e) {
                const x = e as { code?: string };
                if (x.code === "WORKTREE_HAS_WORK") setAsk(true);
                else fail("copy", e);
              }
            }}
          >
            Delete copy
          </button>
          <p className="muted">
            The Hive does not merge for you yet. Merge this branch with Git.
          </p>
          {actionError.copy && (
            <span role="alert" className="error">
              {actionError.copy}
            </span>
          )}
        </section>
      )}
      {ask && selected && (
        <div className="confirm-inline" role="alert">
          This copy has changes or unmerged commits. Delete it and lose those
          changes and commits?{" "}
          <button
            className="btn danger"
            onClick={() =>
              void call("worktrees.remove", {
                worktreeId: selected.id,
                discard: true,
              })
                .then(() => {
                  setAsk(false);
                  setTree("");
                  setPath("");
                  succeed("copy");
                })
                .catch((e) => fail("copy", e))
            }
          >
            Delete copy and lose changes
          </button>
          <button className="btn" onClick={() => setAsk(false)}>
            Keep copy
          </button>
        </div>
      )}
      {files.length === 0 ? (
        loaded &&
        !error && (
          <Stage scene="Git and Diff">
            <h2>No changes here</h2>
            <p>Edited files show up here, line by line.</p>
          </Stage>
        )
      ) : (
        <div className="split">
          <div className="rows pane" aria-label="Changed files">
            {files.map((f) => (
              <button
                key={f.path}
                aria-pressed={path === f.path}
                onClick={() => setPath(f.path)}
              >
                <i
                  className={`dot ${["added", "untracked"].includes(f.change) ? "good" : ["deleted", "conflicted"].includes(f.change) ? "bad" : "busy"}`}
                />
                <code>{f.path}</code>
                <span>{f.change === "untracked" ? "new file" : f.change}</span>
              </button>
            ))}
          </div>
          {path ? (
            <pre className="diff-view mono" aria-label="File diff" tabIndex={0}>
              {diff.split("\n").map((line, i) => (
                <span
                  key={i}
                  className={
                    line.startsWith("+") && !line.startsWith("+++")
                      ? "added"
                      : line.startsWith("-") && !line.startsWith("---")
                        ? "removed"
                        : line.startsWith("@@")
                          ? "hunk"
                          : ""
                  }
                >
                  {line}
                  {"\n"}
                </span>
              ))}
            </pre>
          ) : (
            <p className="nothing muted">Pick a file to see what changed.</p>
          )}
        </div>
      )}
    </div>
  );
}

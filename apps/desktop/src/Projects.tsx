import { Stage } from "./Stage";
import { useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import type { Project } from "./types";

export function Projects({
  projects,
  refresh,
  navigate,
  remove,
}: {
  projects: Project[];
  refresh: () => Promise<void>;
  navigate: (area: string, projectId?: string) => void;
  remove: (id: string) => Promise<void>;
}) {
  const [path, setPath] = useState(""),
    [error, setError] = useState(""),
    [asking, setAsking] = useState("");
  async function add(folder: string) {
    if (!folder.trim()) return;
    try {
      await invoke("projects_add", { path: folder });
      setPath("");
      setError("");
      await refresh();
    } catch (e) {
      setError(String(e));
    }
  }
  async function choose() {
    try {
      const folder = await invoke<string | null>("pick_folder");
      if (folder) await add(folder);
    } catch (e) {
      setError(String(e));
    }
  }
  return (
    <div className={`area-page${projects.length ? "" : " wide"}`}>
      <div className="page-tools">
        <button className="btn primary" onClick={() => void choose()}>
          Choose folder
        </button>
        <form
          className="inline-form"
          onSubmit={(e) => {
            e.preventDefault();
            void add(path);
          }}
        >
          <label className="sr-only" htmlFor="project-path">
            Project folder path
          </label>
          <input
            id="project-path"
            className="field mono"
            value={path}
            onChange={(e) => setPath(e.target.value)}
            placeholder="Or type a folder path"
          />
          <button className="btn" disabled={!path.trim()}>
            Add path
          </button>
        </form>
      </div>
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      {projects.length === 0 ? (
        <Stage scene="Projects">
          <h2>No projects yet</h2>
          <p>Choose a folder to add a project.</p>
        </Stage>
      ) : (
        <div className="project-cards">
          {projects.map((p) => (
            <article className="pane project-card" key={p.id}>
              <div>
                <h2>{p.name}</h2>
                <p className="mono">{p.root_path}</p>
              </div>
              <span className="tag">{p.git ? p.default_branch : "No Git"}</span>
              {asking === p.id ? (
                <div className="actions" role="alert">
                  <span className="muted">
                    Remove from The Hive? The folder stays on your computer.
                  </span>
                  <button
                    className="btn danger"
                    onClick={() => {
                      setAsking("");
                      setError("");
                      remove(p.id).catch((e) => setError(String(e)));
                    }}
                  >
                    Remove
                  </button>
                  <button
                    className="btn"
                    autoFocus
                    onClick={() => setAsking("")}
                  >
                    Keep
                  </button>
                </div>
              ) : (
                <div className="actions">
                  <button
                    className="btn"
                    onClick={() => navigate("Terminal", p.id)}
                  >
                    Terminal
                  </button>
                  <button
                    className="btn"
                    onClick={() => navigate("Git and Diff", p.id)}
                  >
                    Changes
                  </button>
                  <button
                    className="btn quiet"
                    aria-label={`Remove ${p.name}`}
                    onClick={() => setAsking(p.id)}
                  >
                    Remove
                  </button>
                </div>
              )}
            </article>
          ))}
        </div>
      )}
    </div>
  );
}

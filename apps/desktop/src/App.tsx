import React, { useEffect, useRef, useState } from "react";
import { invoke, isTauri } from "@tauri-apps/api/core";
import { descriptions, groups, type Project, type Status } from "./types";
import { Icon, Mark } from "./icons";

const navLabels: Record<string, string> = {
  "AI Providers and Model Router": "AI Providers and Router",
  "Devices and Remote Access": "Devices",
};

function Scene() {
  return (
    <svg
      className="scene"
      viewBox="0 0 1440 860"
      preserveAspectRatio="xMidYMid slice"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="g1" x1="0" y1="0" x2="1" y2="1">
          <stop stopColor="#f3cf45" />
          <stop offset=".45" stopColor="#8a6a08" />
          <stop offset="1" stopColor="#1c1502" />
        </linearGradient>
        <linearGradient id="g2" x1="0" y1="0" x2=".4" y2="1">
          <stop stopColor="#1d1603" />
          <stop offset="1" stopColor="#050403" />
        </linearGradient>
      </defs>
      <path
        d="M1010 90L1382 305L1382 735L1010 950L638 735L638 305z"
        fill="url(#g2)"
      />
      <path
        d="M1010 90L1382 305L1382 735L1010 950L638 735L638 305z"
        fill="none"
        stroke="url(#g1)"
        strokeWidth="26"
        opacity=".3"
        strokeLinejoin="round"
      />
      <path
        d="M1010 90L1382 305L1382 735L1010 950L638 735L638 305z"
        fill="none"
        stroke="url(#g1)"
        strokeWidth="2.5"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function App() {
  const [tauri, setTauri] = useState(false);
  const [windows, setWindows] = useState(false);
  const [area, setArea] = useState("Command Center");
  const [projects, setProjects] = useState<Project[]>([]);
  const [status, setStatus] = useState<Status>({
    state: "starting",
    version: "—",
    data_location: "—",
  });
  const [path, setPath] = useState("");
  const [error, setError] = useState("");
  const [removeId, setRemoveId] = useState<string | null>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);

  async function refresh() {
    try {
      const [list, current] = await Promise.all([
        invoke<Project[]>("projects_list"),
        invoke<Status>("runner_status"),
      ]);
      setProjects(list);
      setStatus(current);
      setError("");
    } catch (e) {
      setError(String(e));
    }
  }
  useEffect(() => {
    const ok = isTauri();
    setTauri(ok);
    setWindows(/Windows/i.test(navigator.userAgent));
    if (!ok) return;
    void refresh();
    const timer = window.setInterval(() => {
      invoke<Status>("runner_status")
        .then((next) => {
          setStatus((previous) => {
            if (previous.state === "starting" && next.state === "running")
              void refresh();
            return next;
          });
        })
        .catch((e) => setError(String(e)));
    }, 2000);
    return () => window.clearInterval(timer);
  }, []);
  useEffect(() => {
    if (removeId) cancelRef.current?.focus();
  }, [removeId]);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") setRemoveId(null);
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, []);
  async function add(e: React.FormEvent) {
    e.preventDefault();
    try {
      await invoke("projects_add", { path });
      setPath("");
      await refresh();
      setError("");
    } catch (e) {
      setError(String(e));
    }
  }
  async function remove(id: string) {
    try {
      await invoke("projects_remove", { id });
      setRemoveId(null);
      await refresh();
      setError("");
    } catch (e) {
      setError(String(e));
    }
  }
  function keyNav(e: React.KeyboardEvent) {
    if (!["ArrowDown", "ArrowUp"].includes(e.key)) return;
    const els = Array.from(
      document.querySelectorAll<HTMLElement>("[data-nav]"),
    );
    const i = els.indexOf(document.activeElement as HTMLElement);
    e.preventDefault();
    els[
      (i + (e.key === "ArrowDown" ? 1 : els.length - 1)) % els.length
    ]?.focus();
  }
  if (!tauri)
    return (
      <main className="outside">
        <h1>The Hive</h1>
        <p>Open this in the Hive app to continue.</p>
      </main>
    );
  const runnerOn = status.state === "running";
  const header = (
    <div className="head">
      <h1>{area}</h1>
    </div>
  );
  return (
    <div className={`window${windows ? " windows" : ""}`}>
      <Scene />
      <div className="bar" data-tauri-drag-region aria-hidden="true" />
      <div className="app">
        <nav className="side" aria-label="Areas">
          <div className="brand">
            <Mark />
            <span>The Hive</span>
          </div>
          <div className="nav-groups" onKeyDown={keyNav}>
            {Object.entries(groups).map(([group, items]) => (
              <section key={group}>
                <h2>{group}</h2>
                {items.map((item) => (
                  <button
                    data-nav
                    key={item}
                    title={navLabels[item] || item}
                    aria-label={navLabels[item] || item}
                    aria-current={area === item ? "page" : undefined}
                    onClick={() => setArea(item)}
                  >
                    <Icon name={item} />
                    <span>{navLabels[item] || item}</span>
                  </button>
                ))}
              </section>
            ))}
          </div>
          <div className="runner">
            <i className={`dot${runnerOn ? " good" : ""}`} />
            {runnerOn ? "Runner is on" : `Runner: ${status.state}`}
          </div>
        </nav>
        <main className="content">
          <section className="view">
            {!descriptions[area] || area === "AI Providers and Model Router"
              ? header
              : null}
            {error && (
              <p role="alert" className="error">
                {error}
              </p>
            )}
            {area === "Command Center" ? (
              <>
                <form className="ask" onSubmit={(e) => e.preventDefault()}>
                  <input
                    aria-label="Describe the work"
                    placeholder="Describe the work. The lead plans it and shares it out."
                    disabled
                  />
                  {projects.length > 0 && (
                    <select aria-label="Project" disabled>
                      {projects.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name}
                        </option>
                      ))}
                    </select>
                  )}
                  <button className="btn gold" disabled>
                    Plan it
                  </button>
                </form>
                <div className="split">
                  <div>
                    <div className="score pane">
                      <p>
                        No tasks yet. Planning arrives with agent connections.
                      </p>
                    </div>
                    <div className="detail pane">
                      <h3>Runner</h3>
                      <dl>
                        <dt>Status</dt>
                        <dd>{status.state}</dd>
                        <dt>Version</dt>
                        <dd>{status.version}</dd>
                        <dt>Projects</dt>
                        <dd>{projects.length}</dd>
                      </dl>
                    </div>
                  </div>
                  <aside className="needs pane">
                    <h3>Needs you</h3>
                    <p>Nothing needs you.</p>
                  </aside>
                </div>
              </>
            ) : area === "Projects" ? (
              <>
                <form className="addp" onSubmit={add}>
                  <label htmlFor="project-path">
                    Project folder
                    <input
                      id="project-path"
                      className="field mono"
                      value={path}
                      onChange={(e) => setPath(e.target.value)}
                      placeholder={
                        windows
                          ? "C:\\Users\\you\\project"
                          : "/Users/you/project"
                      }
                    />
                  </label>
                  <button className="btn gold" disabled={!path.trim()}>
                    Add project
                  </button>
                </form>
                {projects.length === 0 ? (
                  <div className="pane project-empty">
                    No projects yet. Add a folder to start.
                  </div>
                ) : (
                  <div className="pane table-wrap">
                    <table>
                      <thead>
                        <tr>
                          <th>Project</th>
                          <th>Branch</th>
                          <th>Remove</th>
                        </tr>
                      </thead>
                      <tbody>
                        {projects.map((p) => (
                          <tr key={p.id}>
                            <td>
                              <b>{p.name}</b>
                              <span className="mono muted">{p.root_path}</span>
                            </td>
                            <td className="mono">{p.default_branch}</td>
                            <td>
                              {removeId === p.id ? (
                                <div className="confirm-row">
                                  <span>
                                    Remove from The Hive? Nothing will be
                                    deleted from disk.
                                  </span>
                                  <button
                                    className="btn"
                                    onClick={() => void remove(p.id)}
                                  >
                                    Remove
                                  </button>
                                  <button
                                    ref={cancelRef}
                                    className="btn"
                                    onClick={() => setRemoveId(null)}
                                  >
                                    Cancel
                                  </button>
                                </div>
                              ) : (
                                <button
                                  className="btn"
                                  onClick={() => setRemoveId(p.id)}
                                >
                                  Remove
                                </button>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </>
            ) : area === "Settings" ? (
              <div className="settings-layout">
                <div className="pane settings">
                  <dl>
                    <dt>Runner status</dt>
                    <dd>{status.state}</dd>
                    <dt>Runner version</dt>
                    <dd>{status.version}</dd>
                    <dt>Data location</dt>
                    <dd>{status.data_location}</dd>
                  </dl>
                  <p className="signin">
                    Sign-in is not available in this build.
                  </p>
                </div>
                <section className="pane policy">
                  <h2>Open source and provider accounts</h2>
                  <p>
                    The Hive is free and open source. You connect your own
                    accounts and are responsible for them and their provider
                    terms. The Hive never sells, shares or pools access. Being
                    free does not lift provider rules.
                  </p>
                </section>
              </div>
            ) : area === "AI Providers and Model Router" ? (
              <>
                <div className="head-copy">
                  <p>
                    Your own accounts, on this computer. The Hive is free and
                    never resells access.
                  </p>
                  <p className="muted">
                    You are responsible for your accounts and for following each
                    provider's terms. The Hive keeps a connection out of
                    automatic work when its provider forbids that.
                  </p>
                </div>
                <div className="pane provider-empty">
                  No connections yet. Connecting accounts is not built yet.
                </div>
              </>
            ) : (
              <div className="empty">
                <Mark />
                <h1>{area}</h1>
                <p>{descriptions[area]}</p>
              </div>
            )}
          </section>
        </main>
      </div>
    </div>
  );
}

import React, { useEffect, useRef, useState } from "react";
import { invoke, isTauri } from "@tauri-apps/api/core";
import { descriptions, groups, type Project, type Status } from "./types";

export function App() {
  const [tauri, setTauri] = useState(false);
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
        <h1>HIVE</h1>
        <p>Open this in the HIVE app to continue.</p>
      </main>
    );
  return (
    <div className="shell">
      <aside>
        <div className="brand">HIVE</div>
        <nav onKeyDown={keyNav}>
          {Object.entries(groups).map(([group, items]) => (
            <section key={group}>
              <div className="group">{group}</div>
              {items.map((item) => (
                <button
                  data-nav
                  key={item}
                  aria-current={area === item ? "page" : undefined}
                  className={area === item ? "selected" : ""}
                  onClick={() => setArea(item)}
                >
                  {item}
                </button>
              ))}
            </section>
          ))}
        </nav>
      </aside>
      <main className="content">
        <header>
          <h1>{area}</h1>
        </header>
        {error && (
          <p role="alert" className="error">
            {error}
          </p>
        )}
        {area === "Projects" ? (
          <>
            <form className="add" onSubmit={add}>
              <label htmlFor="project-path">Absolute project path</label>
              <div>
                <input
                  id="project-path"
                  value={path}
                  onChange={(e) => setPath(e.target.value)}
                  placeholder="/Users/you/project"
                />
                <button className="primary" disabled={!path.trim()}>
                  Add project
                </button>
              </div>
            </form>
            {projects.length === 0 ? (
              <p className="empty">No projects added.</p>
            ) : (
              <ul className="projects">
                {projects.map((p) => (
                  <li key={p.id}>
                    <div>
                      <strong>{p.name}</strong>
                      <span>{p.root_path}</span>
                    </div>
                    {removeId === p.id ? (
                      <div className="confirm-row">
                        <span>
                          Remove from HIVE? Nothing will be deleted from disk.
                        </span>
                        <button
                          className="quiet"
                          onClick={() => void remove(p.id)}
                        >
                          Remove
                        </button>
                        <button
                          ref={cancelRef}
                          className="quiet"
                          onClick={() => setRemoveId(null)}
                        >
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <button
                        className="quiet"
                        onClick={() => setRemoveId(p.id)}
                      >
                        Remove
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </>
        ) : area === "Settings" ? (
          <div className="settings">
            <p>
              <span>Runner status</span>
              <strong>{status.state}</strong>
            </p>
            <p>
              <span>Runner version</span>
              <strong>{status.version}</strong>
            </p>
            <p>
              <span>Data location</span>
              <strong>{status.data_location}</strong>
            </p>
            <p>Sign-in is not available in this build.</p>
            <section className="policy">
              <h2>Open source and provider accounts</h2>
              <p>
                HIVE is free and open source. You connect your own accounts and
                are responsible for them and their provider terms. HIVE never
                sells, shares or pools access. Being free does not lift provider
                rules.
              </p>
            </section>
          </div>
        ) : area === "Command Center" ? (
          <div className="summary">
            <p>
              Runner state <strong>{status.state}</strong>
            </p>
            <p>
              Projects <strong>{projects.length}</strong>
            </p>
          </div>
        ) : (
          <p>{descriptions[area]}</p>
        )}
      </main>
    </div>
  );
}

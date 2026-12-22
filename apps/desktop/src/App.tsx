import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import { invoke, isTauri } from "@tauri-apps/api/core";
import { descriptions, groups, type Project, type Status } from "./types";
import { Icon, Mark } from "./icons";
import { Graph } from "./Graph";
import { Palette } from "./Palette";
import { AccountPage, useAccount } from "./Account";
import { useUpdates, updateMessage } from "./Updates";

type Theme = "system" | "dark" | "light";
type LogEvent = { time: string; text: string };
const short: Record<string, string> = {
  "AI Providers and Model Router": "AI Providers",
  "Devices and Remote Access": "Devices",
};
function readTheme(): Theme {
  try {
    const v = localStorage.getItem("the-hive.theme");
    return v === "dark" || v === "light" ? v : "system";
  } catch {
    return "system";
  }
}

export function App() {
  const [tauri, setTauri] = useState(false),
    [windows, setWindows] = useState(false),
    [area, setArea] = useState("Command Center");
  const [projects, setProjects] = useState<Project[]>([]),
    [status, setStatus] = useState<Status>({
      state: "starting",
      version: "—",
      data_location: "—",
    });
  const [path, setPath] = useState(""),
    [error, setError] = useState(""),
    [removeId, setRemoveId] = useState<string | null>(null),
    [theme, setTheme] = useState<Theme>(readTheme);
  const [log, setLog] = useState<LogEvent[]>([]),
    [activity, setActivity] = useState(true),
    [paletteOpen, setPaletteOpen] = useState(false);
  const cancelRef = useRef<HTMLButtonElement>(null),
    logRef = useRef<HTMLDivElement>(null),
    stick = useRef(true),
    previousRunner = useRef(""),
    navRef = useRef<HTMLDivElement>(null),
    indicatorRef = useRef<HTMLDivElement>(null);
  const [resolvedTheme, setResolvedTheme] = useState<"dark" | "light">("dark"),
    loadedOnce = useRef(false),
    pollError = useRef("");
  const addLog = (text: string) => {
    const time = new Date().toLocaleTimeString("en-GB", { hour12: false });
    setLog((old) => [...old.slice(-199), { time, text }]);
  };
  async function refresh() {
    try {
      const [list, current] = await Promise.all([
        invoke<Project[]>("projects_list"),
        invoke<Status>("runner_status"),
      ]);
      setProjects(list);
      if (!loadedOnce.current)
        addLog(
          `Loaded ${list.length} ${list.length === 1 ? "project" : "projects"}`,
        );
      loadedOnce.current = true;
      setStatus(current);
      setError("");
      pollError.current = "";
    } catch (e) {
      const message = String(e);
      setError(message);
      addLog(message);
    }
  }
  useEffect(() => {
    const ok = isTauri();
    setTauri(ok);
    setWindows(/Windows/i.test(navigator.userAgent));
    if (!ok) return;
    const poll = () =>
      invoke<Status>("runner_status")
        .then((next) => {
          pollError.current = "";
          setStatus(next);
        })
        .catch((e) => {
          const message = String(e);
          setError(message);
          if (pollError.current !== message) addLog(message);
          pollError.current = message;
        });
    void poll();
    const timer = window.setInterval(poll, 2000);
    return () => window.clearInterval(timer);
  }, []);
  const [account, runAccount] = useAccount(tauri && status.state === "running");
  const updates = useUpdates(tauri);
  // The runner can take seconds to start, so ask for projects once it is up.
  useEffect(() => {
    if (tauri && status.state === "running") void refresh();
  }, [tauri, status.state]);
  useEffect(() => {
    if (removeId) cancelRef.current?.focus();
  }, [removeId]);
  useEffect(() => {
    const fn = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setPaletteOpen((v) => !v);
      }
      if (e.key === "Escape") setRemoveId(null);
    };
    window.addEventListener("keydown", fn);
    return () => window.removeEventListener("keydown", fn);
  }, []);
  useEffect(() => {
    try {
      localStorage.setItem("the-hive.theme", theme);
    } catch {
      /* storage unavailable */
    }
    if (theme === "system") {
      const media = matchMedia("(prefers-color-scheme: dark)");
      const apply = () => {
        const next = media.matches ? "dark" : "light";
        document.documentElement.dataset.theme = next;
        setResolvedTheme(next);
      };
      apply();
      media.addEventListener("change", apply);
      return () => media.removeEventListener("change", apply);
    }
    document.documentElement.dataset.theme = theme;
    setResolvedTheme(theme);
  }, [theme]);
  useEffect(() => {
    if (status.state !== "starting" && previousRunner.current !== status.state)
      addLog(
        status.state === "running"
          ? "Runner is running"
          : `Runner is ${status.state}`,
      );
    previousRunner.current = status.state;
  }, [status.state]);
  useLayoutEffect(() => {
    const el = logRef.current;
    if (el && stick.current) el.scrollTop = el.scrollHeight;
  }, [log, area, activity]);
  // Slide the shared highlight to the open area. It gets its transition only
  // after the first placement, so it does not fly in at launch.
  useLayoutEffect(() => {
    const row = navRef.current?.querySelector<HTMLElement>("[aria-current]");
    const mark = indicatorRef.current;
    if (!mark) return;
    mark.hidden = !row;
    if (!row) return;
    mark.style.transform = `translateY(${row.offsetTop}px)`;
    const id = requestAnimationFrame(() => mark.classList.add("ready"));
    return () => cancelAnimationFrame(id);
  }, [area, tauri]);
  async function add(e: React.FormEvent) {
    e.preventDefault();
    try {
      await invoke("projects_add", { path });
      const name = path.split(/[\\/]/).filter(Boolean).pop() || path;
      addLog(`Added ${name}`);
      setPath("");
      await refresh();
      setError("");
    } catch (e) {
      setError(String(e));
      addLog(String(e));
    }
  }
  async function remove(id: string) {
    const name = projects.find((p) => p.id === id)?.name || id;
    try {
      await invoke("projects_remove", { id });
      addLog(`Removed ${name}`);
      setRemoveId(null);
      await refresh();
      setError("");
    } catch (e) {
      setError(String(e));
      addLog(String(e));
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
        <Mark />
        <h1>The Hive</h1>
        <p>Open this in the Hive app to continue.</p>
      </main>
    );
  const signedIn = account.state === "signed_in";
  const runnerOn = status.state === "running",
    navigate = (next: string) => setArea(next),
    count = projects.length;
  function openAdd() {
    setArea("Projects");
    setTimeout(() => document.getElementById("project-path")?.focus());
  }
  return (
    <div className={`window${windows ? " windows" : ""}`}>
      <div className="app">
        <nav className="side" aria-label="Areas">
          {!windows && <div className="mac-zone" data-tauri-drag-region />}
          <div className="brand">
            <Mark />
            <span>The Hive</span>
          </div>
          <div className="nav-groups" ref={navRef} onKeyDown={keyNav}>
            <div
              className="nav-indicator"
              ref={indicatorRef}
              aria-hidden="true"
            />
            {Object.entries(groups).map(([group, items]) => (
              <section key={group}>
                <h2>{group}</h2>
                {items.map((item) => (
                  <button
                    data-nav
                    key={item}
                    title={item}
                    aria-label={item}
                    aria-current={area === item ? "page" : undefined}
                    onClick={() => navigate(item)}
                  >
                    <Icon name={item} />
                    <span>{short[item] || item}</span>
                  </button>
                ))}
              </section>
            ))}
          </div>
          <button
            className="me"
            aria-current={area === "Account" ? "page" : undefined}
            aria-label={signedIn ? `Account, ${account.email}` : "Sign in"}
            onClick={() => navigate("Account")}
          >
            <i aria-hidden="true">{signedIn ? account.email?.[0] : null}</i>
            <span>{signedIn ? account.name || account.email : "Sign in"}</span>
          </button>
        </nav>
        <div className="main-column">
          <header className="topbar" data-tauri-drag-region>
            <h1>{short[area] || area}</h1>
            <div className="top-actions">
              <button
                className="search-trigger"
                onClick={() => setPaletteOpen(true)}
              >
                <Icon name="Search" />
                <span>Search or jump to</span>
                <kbd>{windows ? "Ctrl K" : "⌘ K"}</kbd>
              </button>
              <button
                className="icon-button"
                aria-label={
                  resolvedTheme === "dark"
                    ? "Use light theme"
                    : "Use dark theme"
                }
                title={
                  resolvedTheme === "dark"
                    ? "Use light theme"
                    : "Use dark theme"
                }
                onClick={() =>
                  setTheme(resolvedTheme === "dark" ? "light" : "dark")
                }
              >
                <Icon name={resolvedTheme === "dark" ? "Moon" : "Sun"} />
              </button>
              <span className="runner-pill">
                <i className={`dot${runnerOn ? " good" : ""}`} />
                {runnerOn ? "Runner on" : `Runner ${status.state}`}
              </span>
              {updates.status.state === "ready" && (
                <button
                  className="text-button update-quick"
                  onClick={updates.install}
                >
                  Restart to update
                </button>
              )}
            </div>
          </header>
          <main className="content">
            <section
              key={area}
              className={`view ${area === "Command Center" ? "command-view" : ""}`}
            >
              {error && area !== "Projects" && (
                <p role="alert" className="error">
                  {error}
                </p>
              )}
              {area === "Command Center" ? (
                <div className="command-grid">
                  <div className="stage">
                    <Graph
                      projects={projects}
                      status={status.state}
                      onNavigate={navigate}
                      onAdd={openAdd}
                    />
                    <form
                      className="composer"
                      onSubmit={(e) => e.preventDefault()}
                    >
                      <div className="composer-row">
                        <input
                          aria-label="Describe the work"
                          placeholder="Describe the work. The lead plans it and shares it out."
                          disabled
                        />
                        {count > 0 && (
                          <select aria-label="Project" disabled>
                            {projects.map((p) => (
                              <option key={p.id} value={p.id}>
                                {p.name}
                              </option>
                            ))}
                          </select>
                        )}
                        <button className="btn primary" disabled>
                          Plan it
                        </button>
                      </div>
                      <p>Planning turns on when agent connections arrive.</p>
                    </form>
                  </div>
                  <section
                    className={`activity${activity ? "" : " collapsed"}`}
                  >
                    <div className="activity-head">
                      <h2>Activity</h2>
                      <button
                        className="icon-button small"
                        aria-label={
                          activity ? "Collapse activity" : "Expand activity"
                        }
                        aria-expanded={activity}
                        onClick={() => setActivity(!activity)}
                      >
                        <Icon name="Chevron" />
                      </button>
                    </div>
                    {activity && (
                      <div
                        className="activity-log mono"
                        role="log"
                        aria-label="Session activity"
                        ref={logRef}
                        onScroll={(e) => {
                          const el = e.currentTarget;
                          stick.current =
                            el.scrollHeight - el.scrollTop - el.clientHeight <
                            28;
                        }}
                      >
                        {log.map((entry, i) => (
                          <div key={`${entry.time}-${i}`}>
                            <time>{entry.time}</time>
                            <span>{entry.text}</span>
                          </div>
                        ))}
                      </div>
                    )}
                  </section>

                  <aside className="right-rail">
                    <section className="rail-panel">
                      <h2>Account</h2>
                      {signedIn ? (
                        <p className="muted">
                          This computer is on your account.
                        </p>
                      ) : (
                        <p className="muted">
                          Sign in to add this computer to your account.
                        </p>
                      )}
                      <button
                        className="btn"
                        onClick={() => navigate("Account")}
                      >
                        {signedIn ? "Open account" : "Sign in"}
                      </button>
                    </section>
                    <section className="rail-panel">
                      <h2>Needs you</h2>
                      <p className="muted">Nothing needs you.</p>
                    </section>
                    <section className="rail-panel">
                      <h2>Runner</h2>
                      <dl>
                        <dt>Status</dt>
                        <dd>
                          <i className={`dot${runnerOn ? " good" : ""}`} />
                          {status.state}
                        </dd>
                        <dt>Version</dt>
                        <dd className="mono">{updates.status.current}</dd>
                        <dt>Projects</dt>
                        <dd>{count}</dd>
                      </dl>
                    </section>
                    <section className="rail-panel">
                      <div className="rail-title">
                        <h2>Projects</h2>
                        <button
                          className="text-button"
                          onClick={() => navigate("Projects")}
                        >
                          View all
                        </button>
                      </div>
                      {count ? (
                        projects.slice(0, 6).map((p) => (
                          <button
                            className="project-link"
                            key={p.id}
                            onClick={() => navigate("Projects")}
                          >
                            <span>{p.name}</span>
                            <code>{p.default_branch}</code>
                          </button>
                        ))
                      ) : (
                        <>
                          <p className="muted">No projects yet.</p>
                          <button className="btn primary" onClick={openAdd}>
                            <Icon name="Plus" />
                            Add project
                          </button>
                        </>
                      )}
                    </section>
                  </aside>
                </div>
              ) : area === "Projects" ? (
                <div className="area-page">
                  <form className="addp" onSubmit={add}>
                    <label htmlFor="project-path">
                      Project folder
                      <input
                        id="project-path"
                        aria-describedby={error ? "project-error" : undefined}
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
                    <button className="btn primary" disabled={!path.trim()}>
                      <Icon name="Plus" />
                      Add project
                    </button>
                  </form>
                  {error && (
                    <p id="project-error" role="alert" className="error">
                      {error}
                    </p>
                  )}
                  {projects.length === 0 ? (
                    <div className="empty project-empty">
                      <div>
                        <h2>No projects yet</h2>
                        <p>Add a folder to start.</p>
                      </div>
                    </div>
                  ) : (
                    <div className="pane table-wrap">
                      <table>
                        <thead>
                          <tr>
                            <th>Project</th>
                            <th>Branch</th>
                            <th>Actions</th>
                          </tr>
                        </thead>
                        <tbody>
                          {projects.map((p) => (
                            <tr key={p.id}>
                              <td>
                                <div className="project-name">
                                  <span className="project-glyph">
                                    <Icon name="Projects" />
                                  </span>
                                  <div>
                                    <b>{p.name}</b>
                                    <span
                                      className="mono muted path-text"
                                      title={p.root_path}
                                    >
                                      {p.root_path}
                                    </span>
                                  </div>
                                </div>
                              </td>
                              <td>
                                <code>{p.default_branch}</code>
                              </td>
                              <td>
                                {removeId === p.id ? (
                                  <div className="confirm-row">
                                    <span>
                                      Remove from The Hive? Nothing will be
                                      deleted from disk.
                                    </span>
                                    <button
                                      className="btn danger"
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
                </div>
              ) : area === "Account" ? (
                <AccountPage account={account} run={runAccount} />
              ) : area === "Settings" ? (
                <div className="area-page">
                  <section className="settings">
                    <h2>Appearance</h2>
                    <div
                      className="segmented"
                      role="radiogroup"
                      aria-label="Appearance"
                    >
                      {(["system", "dark", "light"] as Theme[]).map((v) => (
                        <label key={v}>
                          <input
                            type="radio"
                            name="theme"
                            checked={theme === v}
                            onChange={() => setTheme(v)}
                          />
                          {v[0].toUpperCase() + v.slice(1)}
                        </label>
                      ))}
                    </div>
                  </section>
                  <section className="settings">
                    <h2>Updates</h2>
                    <dl>
                      <dt>Current version</dt>
                      <dd className="mono">{updates.status.current}</dd>
                    </dl>
                    <p role="status" aria-live="polite">
                      {updateMessage(updates.status)}
                    </p>
                    <div className="update-actions">
                      <button
                        className="btn"
                        disabled={
                          updates.status.state === "checking" ||
                          updates.status.state === "downloading" ||
                          updates.status.state === "installing"
                        }
                        onClick={() =>
                          updates.status.state === "ready"
                            ? updates.install()
                            : updates.check()
                        }
                      >
                        {updates.status.state === "ready"
                          ? "Restart to update"
                          : updates.status.state === "checking"
                            ? "Checking…"
                            : "Check for updates"}
                      </button>
                      <label className="update-auto">
                        <input
                          type="checkbox"
                          checked={updates.status.auto}
                          onChange={(e) => updates.setAuto(e.target.checked)}
                        />{" "}
                        Install updates automatically
                      </label>
                    </div>
                  </section>
                  <section className="settings">
                    <h2>Runner</h2>
                    <dl>
                      <dt>Status</dt>
                      <dd>{status.state}</dd>
                      <dt>Version</dt>
                      <dd className="mono">{updates.status.current}</dd>
                      <dt>Data location</dt>
                      <dd className="mono">{status.data_location}</dd>
                    </dl>
                  </section>
                  <section className="settings">
                    <h2>Account</h2>
                    <p>{signedIn ? account.email : "You are not signed in."}</p>
                    <button className="btn" onClick={() => navigate("Account")}>
                      {signedIn ? "Open account" : "Sign in"}
                    </button>
                  </section>
                  <section className="settings">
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
                <div className="area-page">
                  <div className="intro">
                    <p>
                      Your own accounts, on this computer. The Hive is free and
                      never resells access.
                    </p>
                    <p className="muted">
                      You are responsible for your accounts and for following
                      each provider's terms. The Hive keeps a connection out of
                      automatic work when its provider forbids that.
                    </p>
                  </div>
                  <div className="provider-list pane">
                    {["Lead", "Worker", "Reviewer"].map((role) => (
                      <div className="provider-row" key={role}>
                        <span className="role-icon">{role[0]}</span>
                        <b>{role}</b>
                        <span className="muted">Not connected</span>
                      </div>
                    ))}
                    <p>
                      No connections yet. Connecting accounts is not built yet.
                    </p>
                  </div>
                </div>
              ) : (
                <div className="empty">
                  <div>
                    <span className="empty-icon">
                      <Icon name={area} />
                    </span>
                    <h2>{short[area] || area}</h2>
                    <p>{descriptions[area]}</p>
                  </div>
                </div>
              )}
            </section>
          </main>
          <footer className="statusbar">
            <span>
              <i className={`dot${runnerOn ? " good" : ""}`} />
              {status.state}
            </span>
            <code>{updates.status.current}</code>
            <span>
              {count} {count === 1 ? "project" : "projects"}
            </span>
            <code className="location" title={status.data_location}>
              {status.data_location}
            </code>
          </footer>
        </div>
      </div>
      <Palette
        open={paletteOpen}
        onClose={() => setPaletteOpen(false)}
        area={area}
        onNavigate={navigate}
        theme={theme}
        onTheme={setTheme}
        onRefresh={() => void refresh()}
        onCheckUpdates={updates.check}
      />
    </div>
  );
}

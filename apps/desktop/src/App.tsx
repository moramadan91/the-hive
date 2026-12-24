import { direction } from "@the-hive/ui/words.ts";
import { Stage } from "./Stage";
import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import { invoke, isTauri } from "@tauri-apps/api/core";
import { descriptions, groups, type Project, type Status } from "./types";
import { Icon, Mark } from "./icons";
import { Dots } from "./Dots";
import { Graph } from "./Graph";
import { Palette } from "./Palette";
import { AccountPage, useAccount } from "./Account";
import { useUpdates, updateMessage } from "./Updates";
import { SpeechSettings } from "./Mic";
import { Projects } from "./Projects";
import { TerminalPage } from "./Terminal";
import { Tasks } from "./Tasks";
import { Changes } from "./Changes";
import { Agents } from "./Agents";
import { Devices } from "./Devices";
import { Images } from "./Images";
import { Seo } from "./Seo";
import { Renders } from "./Renders";
import { Plans, needsYou, planStatus } from "./Plans";
import { Usage } from "./Usage";
import { call, type Agent, type Plan } from "./api";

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
    [area, setArea] = useState("Command Center"),
    [pageProject, setPageProject] = useState<string | undefined>(),
    [pageTree, setPageTree] = useState<string | undefined>(),
    [goal, setGoal] = useState(""),
    [goalProject, setGoalProject] = useState(""),
    [plans, setPlans] = useState<Plan[]>([]);
  const [agents, setAgents] = useState<Agent[]>([]);
  const [projects, setProjects] = useState<Project[]>([]),
    [status, setStatus] = useState<Status>({
      state: "starting",
      version: "—",
      data_location: "—",
    });
  const [error, setError] = useState(""),
    [theme, setTheme] = useState<Theme>(readTheme);
  const [updateConfirm, setUpdateConfirm] = useState(false);
  const [runSettings, setRunSettings] = useState({
    retention_days: 30 as number | null,
    parallel_runs: 2,
    time_limit_min: 60,
    silence_limit_min: 10,
  });
  const [log, setLog] = useState<LogEvent[]>([]),
    [activity, setActivity] = useState(true),
    [paletteOpen, setPaletteOpen] = useState(false);
  const logRef = useRef<HTMLDivElement>(null),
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
      void call<Agent[]>("agents.list", { rescan: false })
        .then(setAgents)
        .catch(() => {});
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
    if (!tauri || area !== "Command Center") return;
    void call<Agent[]>("agents.list", { rescan: false })
      .then(setAgents)
      .catch(() => {});
    const load = () =>
      void call<Plan[]>("plans.list")
        .then(setPlans)
        .catch(() => {});
    load();
    const timer = window.setInterval(load, 3000);
    return () => window.clearInterval(timer);
  }, [tauri, area]);
  useEffect(() => {
    if (tauri && status.state === "running")
      void import("./api").then(({ call }) =>
        call<typeof runSettings>("settings.get")
          .then(setRunSettings)
          .catch(() => {}),
      );
  }, [tauri, status.state]);
  useEffect(() => {
    const fn = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setPaletteOpen((v) => !v);
      }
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
  async function remove(id: string) {
    const name = projects.find((p) => p.id === id)?.name || id;
    try {
      await invoke("projects_remove", { id });
      addLog(`Removed ${name}`);
      await refresh();
      setError("");
    } catch (e) {
      addLog(String(e));
      throw e;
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
    navigate = (next: string, projectId?: string, worktreeId?: string) => {
      setPageProject(projectId);
      setPageTree(worktreeId);
      setArea(next);
    },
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
                  onClick={() => setUpdateConfirm(true)}
                >
                  Restart to update
                </button>
              )}
            </div>
          </header>
          <main className="content">
            {area !== "Command Center" && <Dots />}
            <section
              key={area}
              className={`view ${area === "Command Center" ? "command-view" : ""}`}
            >
              {updateConfirm && (
                <div className="confirm-inline" role="alert">
                  Restarting stops running tasks and terminals. Restart to
                  update?{" "}
                  <button
                    className="btn primary"
                    onClick={() => {
                      setUpdateConfirm(false);
                      updates.install();
                    }}
                  >
                    Restart to update
                  </button>
                  <button
                    className="btn"
                    onClick={() => setUpdateConfirm(false)}
                  >
                    Cancel
                  </button>
                </div>
              )}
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
                      agents={agents}
                      status={status.state}
                      onNavigate={navigate}
                      onAdd={openAdd}
                    />
                    <form
                      className="composer"
                      onSubmit={(e) => {
                        e.preventDefault();
                        navigate("Plans", goalProject || projects[0]?.id);
                      }}
                    >
                      <div className="composer-row">
                        <input
                          aria-label="Describe the work"
                          placeholder="Describe the work. The lead plans it and shares it out."
                          dir={direction(goal)}
                          maxLength={10000}
                          value={goal}
                          onChange={(e) => setGoal(e.target.value)}
                        />
                        {count > 0 && (
                          <select
                            aria-label="Project"
                            value={goalProject || projects[0].id}
                            onChange={(e) => setGoalProject(e.target.value)}
                          >
                            {projects.map((p) => (
                              <option key={p.id} value={p.id}>
                                {p.name}
                              </option>
                            ))}
                          </select>
                        )}
                        <button className="btn primary" disabled={!goal.trim()}>
                          Plan it
                        </button>
                      </div>
                      <p>
                        Next you pick the lead. Nothing runs until you approve
                        its plan.
                      </p>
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
                      {plans.filter(needsYou).map((p) => (
                        <button
                          className="project-link"
                          key={p.id}
                          onClick={() => {
                            setGoal("");
                            navigate("Plans", undefined, p.id);
                          }}
                        >
                          <span dir={direction(p.goal.split("\n")[0])}>
                            {p.goal.split("\n")[0]}
                          </span>
                          <small>{planStatus[p.status]}</small>
                        </button>
                      ))}
                      {!plans.some(needsYou) && (
                        <p className="muted">Nothing needs you.</p>
                      )}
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
                <Projects
                  projects={projects}
                  refresh={refresh}
                  navigate={navigate}
                  remove={remove}
                />
              ) : area === "Terminal" ? (
                <TerminalPage
                  projects={projects}
                  theme={resolvedTheme}
                  initialProject={pageProject}
                />
              ) : area === "Plans" ? (
                <Plans
                  projects={projects}
                  navigate={navigate}
                  initialProject={pageProject}
                  initialGoal={goal}
                  initialPlan={pageTree}
                  onGoalUsed={() => setGoal("")}
                />
              ) : area === "Usage" ? (
                <Usage navigate={navigate} />
              ) : area === "Task Queue" ? (
                <Tasks projects={projects} navigate={navigate} />
              ) : area === "Renders" ? (
                <Renders projects={projects} navigate={navigate} />
              ) : area === "Images" ? (
                <Images projects={projects} navigate={navigate} />
              ) : area === "SEO" ? (
                <Seo projects={projects} navigate={navigate} />
              ) : area === "Git and Diff" ? (
                <Changes
                  projects={projects}
                  initialProject={pageProject}
                  initialTree={pageTree}
                />
              ) : area === "Agent Manager" ? (
                <Agents theme={resolvedTheme} navigate={navigate} />
              ) : area === "Devices and Remote Access" ? (
                <Devices navigate={navigate} />
              ) : area === "Account" ? (
                <AccountPage account={account} run={runAccount} />
              ) : area === "Settings" ? (
                <div className="area-page">
                  <section className="settings">
                    <h2>Runs</h2>
                    <div className="run-settings">
                      {[
                        [
                          "parallel_runs",
                          "Parallel runs",
                          [1, 2, 3, 4, 5, 6, 7, 8],
                        ],
                        [
                          "time_limit_min",
                          "Time limit (minutes)",
                          [15, 30, 60, 120, 240],
                        ],
                        [
                          "silence_limit_min",
                          "Limit without output (minutes)",
                          [5, 10, 30, 60],
                        ],
                        ["retention_days", "Keep logs", [7, 30, 90, "always"]],
                      ].map(([key, label, values]) => (
                        <label key={String(key)}>
                          {label}
                          <select
                            value={String(
                              runSettings[
                                String(key) as keyof typeof runSettings
                              ] ?? "always",
                            )}
                            onChange={(e) => {
                              const v =
                                e.target.value === "always"
                                  ? null
                                  : Number(e.target.value);
                              void import("./api").then(({ call }) =>
                                call<typeof runSettings>("settings.set", {
                                  [String(key)]: v,
                                })
                                  .then(setRunSettings)
                                  .catch((x) => setError(String(x))),
                              );
                            }}
                          >
                            {(values as (number | string)[]).map((v) => (
                              <option key={String(v)} value={String(v)}>
                                {v === "always" ? "Always" : v}
                              </option>
                            ))}
                          </select>
                        </label>
                      ))}
                    </div>
                  </section>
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
                  <SpeechSettings />
                  <section className="settings">
                    <h2>Updates</h2>
                    <dl>
                      <dt>Current version</dt>
                      <dd className="mono">{updates.status.current}</dd>
                    </dl>
                    <p role="status" aria-live="polite">
                      {updateMessage(updates.status)}
                    </p>
                    {!updates.status.store && (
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
                              ? setUpdateConfirm(true)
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
                    )}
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
                <Stage scene={area}>
                  <h2>AI Providers</h2>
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
                  <p>
                    Claude Code, Codex, Muse Code and Antigravity connect in
                    Agent Manager.
                  </p>
                  <button
                    className="btn primary"
                    onClick={() => navigate("Agent Manager")}
                  >
                    Open Agent Manager
                  </button>
                </Stage>
              ) : (
                <Stage scene={area}>
                  <h2>{short[area] || area}</h2>
                  <p>{descriptions[area]}</p>
                </Stage>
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

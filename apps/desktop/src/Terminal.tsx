import { rtlRuns } from "@the-hive/ui/words.ts";
import { useEffect, useRef, useState } from "react";
import { Terminal as XTerminal } from "@xterm/xterm";
import { FitAddon } from "@xterm/addon-fit";
import "@xterm/xterm/css/xterm.css";
import { call, type TerminalInfo, errorMessage } from "./api";
import { Stage } from "./Stage";
import type { Project } from "./types";

/** xterm draws every letter in its own cell, from the left. Arabic needs whole
 * phrases, so join them and give each one exactly the cells it covers.
 * shortcut: xterm splits a phrase again while the cursor or the edge of a
 * selection is inside it, until xterm.js itself supports right to left. */
function joinArabic(term: XTerminal) {
  term.registerCharacterJoiner(rtlRuns);
  const rows = term.element!.querySelector(".xterm-rows")!;
  // Not onRender: xterm also redraws on focus, blur, selection and links, and
  // says nothing then.
  const watch = new MutationObserver((changes) => {
    const cell = rows.clientWidth / term.cols;
    for (const row of new Set(changes.map((x) => x.target as Element)))
      for (const span of row.querySelectorAll("span")) {
        const text = span.textContent ?? "";
        if (!rtlRuns(text).length) continue;
        span.dir = "rtl";
        span.style.letterSpacing = "0";
        // Vowel marks sit on their letter and take no cell.
        span.style.width = `${text.replace(/\p{M}/gu, "").length * cell}px`;
      }
  });
  watch.observe(rows, { childList: true, subtree: true });
}

export function XtermView({
  terminalId,
  theme,
}: {
  terminalId: string;
  theme: "dark" | "light";
}) {
  const host = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!host.current) return;
    const term = new XTerminal({
      allowProposedApi: true, // registerCharacterJoiner needs it
      fontFamily: '"JetBrains Mono Variable", monospace',
      fontSize: 12,
      scrollback: 5000,
      theme:
        theme === "dark"
          ? { background: "#15161d", foreground: "#f8f8fb", cursor: "#8ccbf2" }
          : { background: "#ffffff", foreground: "#20212b", cursor: "#226f9f" },
    });
    const fit = new FitAddon();
    term.loadAddon(fit);
    term.open(host.current);
    joinArabic(term);
    let live = true,
      offset = 0,
      catching = true;
    const resize = () => {
      if (!host.current) return;
      fit.fit();
      void call("terminal.resize", {
        terminalId,
        cols: term.cols,
        rows: term.rows,
      }).catch(() => {});
    };
    const observer = new ResizeObserver(resize);
    observer.observe(host.current);
    resize();
    const input = term.onData((data) => {
      void call("terminal.write", { terminalId, data }).catch(() => {});
    });
    const loop = async () => {
      while (live) {
        try {
          const c = await call<{
            data: string;
            next: number;
            truncated: boolean;
            exited: boolean;
            exit_code: number | null;
          }>("terminal.read", { terminalId, after: offset, waitMs: 2000 });
          if (!live) break;
          offset = c.next;
          if (c.data) {
            if (catching && c.data.length < 131072) {
              await new Promise<void>((r) => term.write(c.data, r));
              catching = false;
            } else term.write(c.data);
          }
          if (c.exited) break;
        } catch {
          if (live) await new Promise((r) => setTimeout(r, 1000));
        }
      }
    };
    void loop();
    return () => {
      live = false;
      observer.disconnect();
      input.dispose();
      term.dispose();
    };
  }, [terminalId, theme]);
  return (
    <div
      className="terminal-surface"
      ref={host}
      aria-label="Sign-in terminal"
    />
  );
}

export function TerminalPage({
  projects,
  theme,
  initialProject,
}: {
  projects: Project[];
  theme: "dark" | "light";
  initialProject?: string;
}) {
  const [tabs, setTabs] = useState<TerminalInfo[]>([]),
    [active, setActive] = useState(""),
    [project, setProject] = useState(initialProject || projects[0]?.id || ""),
    [error, setError] = useState(""),
    [confirm, setConfirm] = useState("");
  const terminalRef = useRef<HTMLDivElement>(null),
    xterm = useRef<XTerminal | null>(null),
    offset = useRef(0),
    shownExits = useRef(new Set<string>()),
    live = useRef(true);
  async function refresh() {
    try {
      const list = await call<TerminalInfo[]>("terminal.list");
      setTabs(list);
      setActive((old) => old || list[0]?.id || "");
    } catch (e) {
      setError(errorMessage(e));
    }
  }
  useEffect(() => {
    live.current = true;
    void refresh();
    return () => {
      live.current = false;
    };
  }, []);
  const current = tabs.find((t) => t.id === active);
  useEffect(() => {
    if (!current || !terminalRef.current) return;
    const terminalId = current.id;
    const term = new XTerminal({
      allowProposedApi: true, // registerCharacterJoiner needs it
      fontFamily: '"JetBrains Mono Variable", monospace',
      fontSize: 12,
      scrollback: 5000,
      theme:
        theme === "dark"
          ? { background: "#15161d", foreground: "#f8f8fb", cursor: "#8ccbf2" }
          : { background: "#ffffff", foreground: "#20212b", cursor: "#226f9f" },
    });
    const fit = new FitAddon();
    term.loadAddon(fit);
    term.open(terminalRef.current);
    joinArabic(term);
    xterm.current = term;
    offset.current = 0;
    let reading = true;
    let writing = false;
    let catchingUp = true;
    let lastCols = 0;
    let lastRows = 0;
    let exitShown = current.exited || shownExits.current.has(terminalId);
    let resizing = false;
    const queue: string[] = [];
    const flush = async () => {
      if (writing || catchingUp || !reading) return;
      writing = true;
      try {
        while (queue.length && reading) {
          let data = queue.shift()!;
          while (data.length && reading) {
            const part = data.slice(0, 64000);
            data = data.slice(part.length);
            await call("terminal.write", { terminalId, data: part });
          }
        }
      } catch (e) {
        if (reading) setError(errorMessage(e));
      } finally {
        writing = false;
      }
    };
    const input = term.onData((data) => {
      if (catchingUp) return;
      queue.push(data);
      void flush();
    });
    const resize = () => {
      if (!reading || resizing || !terminalRef.current) return;
      const { width, height } = terminalRef.current.getBoundingClientRect();
      if (width <= 0 || height <= 0) return;
      resizing = true;
      fit.fit();
      resizing = false;
      if (term.cols === lastCols && term.rows === lastRows) return;
      lastCols = term.cols;
      lastRows = term.rows;
      void call("terminal.resize", {
        terminalId,
        cols: lastCols,
        rows: lastRows,
      }).catch((e) => setError(errorMessage(e)));
    };
    const observer = new ResizeObserver(resize);
    observer.observe(terminalRef.current);
    resize();
    const loop = async () => {
      while (reading && live.current) {
        try {
          const chunk = await call<{
            data: string;
            next: number;
            truncated: boolean;
            exited: boolean;
            exit_code: number | null;
          }>("terminal.read", {
            terminalId,
            after: offset.current,
            waitMs: 2000,
          });
          if (!reading) break;
          if (chunk.truncated) {
            term.writeln("\r\n[Earlier terminal output was dropped]");
            offset.current = 0;
          }
          offset.current = chunk.next;
          if (catchingUp && chunk.data.length < 131072) {
            await new Promise<void>((resolve) =>
              term.write(chunk.data, resolve),
            );
            catchingUp = false;
          } else {
            term.write(chunk.data);
          }
          if (chunk.exited) {
            setTabs((old) =>
              old.map((item) =>
                item.id === terminalId
                  ? { ...item, exited: true, exit_code: chunk.exit_code }
                  : item,
              ),
            );
            if (!exitShown) {
              exitShown = true;
              shownExits.current.add(terminalId);
              term.writeln(
                `\r\n[Shell ended with exit code ${chunk.exit_code ?? "unknown"}]`,
              );
            }
            break;
          }
        } catch (e) {
          if (!reading || !live.current) break;
          if (
            e &&
            typeof e === "object" &&
            "code" in e &&
            e.code === "NOT_FOUND"
          ) {
            setTabs((old) => old.filter((item) => item.id !== terminalId));
            setActive((old) =>
              old === terminalId
                ? (tabs.find((item) => item.id !== terminalId)?.id ?? "")
                : old,
            );
            break;
          }
          setError(errorMessage(e));
          await new Promise((resolve) => setTimeout(resolve, 1000));
        }
      }
    };
    void loop();
    return () => {
      reading = false;
      observer.disconnect();
      input.dispose();
      term.dispose();
      xterm.current = null;
    };
  }, [current?.id, theme]);
  async function open() {
    try {
      const t = await call<TerminalInfo>("terminal.open", {
        projectId: project,
        worktreeId: null,
        cols: 80,
        rows: 24,
      });
      setTabs((old) => [...old, t]);
      setActive(t.id);
      setError("");
    } catch (e) {
      setError(errorMessage(e));
    }
  }
  async function close(id: string) {
    try {
      await call("terminal.close", { terminalId: id });
      setTabs((old) => old.filter((t) => t.id !== id));
      if (active === id) setActive(tabs.find((t) => t.id !== id)?.id || "");
      setConfirm("");
      setError("");
    } catch (e) {
      setError(errorMessage(e));
    }
  }
  const picker = projects.length > 0 && (
    <>
      <label className="sr-only" htmlFor="terminal-project">
        Project
      </label>
      <select
        id="terminal-project"
        value={project}
        onChange={(e) => setProject(e.target.value)}
      >
        {projects.map((p) => (
          <option key={p.id} value={p.id}>
            {p.name}
          </option>
        ))}
      </select>
    </>
  );
  return (
    <div className={`terminal-page${tabs.length ? "" : " bare"}`}>
      {tabs.length > 0 && (
        <div className="terminal-toolbar">
          <div className="terminal-tabs" role="tablist" aria-label="Terminals">
            {tabs.map((t) => (
              <div
                className={`terminal-tab${active === t.id ? " selected" : ""}`}
                key={t.id}
              >
                <button
                  id={`terminal-tab-${t.id}`}
                  role="tab"
                  aria-controls="terminal-panel"
                  aria-selected={active === t.id}
                  tabIndex={active === t.id ? 0 : -1}
                  onKeyDown={(e) => {
                    if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
                      e.preventDefault();
                      const index = tabs.findIndex((tab) => tab.id === t.id);
                      const next =
                        tabs[
                          (index +
                            (e.key === "ArrowRight" ? 1 : -1) +
                            tabs.length) %
                            tabs.length
                        ];
                      setActive(next.id);
                      document
                        .getElementById(`terminal-tab-${next.id}`)
                        ?.focus();
                    }
                  }}
                  onClick={() => {
                    setActive(t.id);
                    setConfirm("");
                  }}
                >
                  {projects.find((p) => p.id === t.project_id)?.name || t.title}
                </button>
                <button
                  aria-label={`Close terminal for ${t.title}`}
                  onClick={() =>
                    t.exited ? void close(t.id) : setConfirm(t.id)
                  }
                >
                  <svg
                    aria-hidden="true"
                    viewBox="0 0 16 16"
                    width="12"
                    height="12"
                  >
                    <path
                      d="M3 3l10 10M13 3L3 13"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.7"
                    />
                  </svg>
                </button>
              </div>
            ))}
          </div>
          {picker}
          <button
            className="btn primary"
            disabled={!project}
            onClick={() => void open()}
          >
            New terminal
          </button>
        </div>
      )}
      {confirm && (
        <div className="confirm-inline" role="alert">
          This shell is running. Closing it stops the shell.
          <button className="btn danger" onClick={() => void close(confirm)}>
            Close terminal
          </button>
          <button className="btn" onClick={() => setConfirm("")}>
            Keep open
          </button>
        </div>
      )}
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      {tabs.length ? (
        <div
          id="terminal-panel"
          role="tabpanel"
          aria-labelledby={`terminal-tab-${active}`}
          className="terminal-surface"
          ref={terminalRef}
          aria-label="Terminal"
        />
      ) : (
        <Stage scene="Terminal">
          <h2>Terminal</h2>
          <p>
            {projects.length
              ? "A terminal opens in the folder of the project you pick."
              : "Add a project first. A terminal opens in its folder."}
          </p>
          <div className="actions">
            {picker}
            <button
              className="btn primary"
              disabled={!project}
              onClick={() => void open()}
            >
              New terminal
            </button>
          </div>
        </Stage>
      )}
    </div>
  );
}

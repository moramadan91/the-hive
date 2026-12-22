import { randomUUID } from "node:crypto";
import { existsSync, realpathSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { delimiter } from "node:path";
import {
  executableInvocation,
  openTerminal,
  type Terminal,
} from "@the-hive/terminal";
import { userShell, fail } from "./common.ts";
type Entry = {
  id: string;
  project_id: string | null;
  worktree_id: string | null;
  title: string;
  cwd: string;
  terminal: Terminal;
};
export class Terminals {
  private items = new Map<string, Entry>();
  list() {
    return [...this.items.values()]
      .filter((x) => x.project_id !== null)
      .map(({ terminal, ...x }) => ({
        ...x,
        exited: terminal.exited,
        exit_code: terminal.exitCode,
      }));
  }
  hasProject(id: string) {
    this.dropExited();
    return [...this.items.values()].some((x) => x.project_id === id);
  }
  hasWorktree(id: string) {
    this.dropExited();
    return [...this.items.values()].some((x) => x.worktree_id === id);
  }
  private dropExited() {
    for (const [id, x] of this.items)
      if (x.terminal.exited) this.items.delete(id);
  }
  async open(
    projectId: string,
    worktreeId: string | null,
    cwd: string,
    env: Record<string, string>,
    cols: number,
    rows: number,
    projectName = "Terminal",
  ) {
    this.dropExited();
    if ([...this.items.values()].filter((x) => !x.terminal.exited).length >= 16)
      throw Object.assign(new Error("Terminal limit reached"), {
        code: "LIMIT_REACHED",
      });
    if (!existsSync(cwd))
      throw Object.assign(new Error("Terminal folder does not exist"), {
        code: "INVALID_PATH",
      });
    cwd = realpathSync(cwd);
    let shell: string, args: string[];
    if (process.platform === "win32") {
      const pathDirs = (env.PATH ?? "").split(delimiter);
      const pwsh = pathDirs
        .map((dir) => join(dir, "pwsh.exe"))
        .find(existsSync);
      shell =
        pwsh ??
        (process.env.SystemRoot
          ? join(
              process.env.SystemRoot,
              "System32/WindowsPowerShell/v1.0/powershell.exe",
            )
          : "C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe");
      args = ["-NoLogo"];
    } else {
      shell = userShell();
      args = ["-l"];
      env = {
        ...env,
        TERM: "xterm-256color",
        COLORTERM: "truecolor",
        TERM_PROGRAM: "TheHive",
      };
    }
    const id = randomUUID();
    let terminal: Terminal;
    try {
      terminal = openTerminal({ shell, args, cwd, env, cols, rows });
    } catch {
      throw fail("TERMINAL_FAILED", "Terminal could not be started");
    }
    const entry = {
      id,
      project_id: projectId,
      worktree_id: worktreeId,
      title: worktreeId ? `${projectName} copy` : projectName,
      cwd,
      terminal,
    };
    this.items.set(id, entry);
    return {
      id: entry.id,
      project_id: entry.project_id,
      worktree_id: entry.worktree_id,
      title: entry.title,
      cwd: entry.cwd,
      exited: false,
      exit_code: null,
    };
  }
  async openAgent(
    agentId: string,
    executable: string,
    args: string[],
    env: Record<string, string>,
    cols: number,
    rows: number,
  ) {
    this.dropExited();
    if (
      [...this.items.values()].some(
        (x) =>
          x.project_id === null &&
          x.title === `Sign in: ${agentId}` &&
          !x.terminal.exited,
      )
    )
      throw fail("RUN_ACTIVE", "Sign-in terminal is already open");
    const id = randomUUID();
    const invocation = executableInvocation(executable, args);
    const terminal = openTerminal({
      shell: invocation.executable,
      args: invocation.windowsVerbatimArguments
        ? invocation.args.join(" ")
        : invocation.args,
      cwd: homedir(),
      env,
      cols,
      rows,
    });
    const entry = {
      id,
      project_id: null,
      worktree_id: null,
      title: `Sign in: ${agentId}`,
      cwd: homedir(),
      terminal,
    };
    this.items.set(id, entry);
    return {
      id,
      project_id: null,
      worktree_id: null,
      title: entry.title,
      cwd: entry.cwd,
      exited: false,
      exit_code: null,
    };
  }
  get(id: string) {
    const t = this.items.get(id);
    if (!t)
      throw Object.assign(new Error("Terminal not found"), {
        code: "NOT_FOUND",
      });
    return t.terminal;
  }
  async close(id: string) {
    const t = this.get(id);
    await t.close();
    this.items.delete(id);
    return { ok: true as const };
  }
  async closeAll() {
    await Promise.all(
      [...this.items.keys()].map((id) => this.close(id).catch(() => {})),
    );
  }
}

import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { existsSync, realpathSync, statSync } from "node:fs";
import { delimiter, isAbsolute, join, relative, resolve, sep } from "node:path";
import { homedir } from "node:os";
import { buildEnv } from "@the-hive/terminal";
import { userShell } from "./common.ts";

export type AgentInfo = {
  id: string;
  name: string;
  installed: boolean;
  path: string | null;
  version: string | null;
  problem: string | null;
};
export function cmdVersionArgs(path: string): string[] {
  return ["/d", "/s", "/c", `\"\"${path}\" --version\"`];
}

export async function buildPath(): Promise<string> {
  const launch = process.env.PATH ?? "";
  const fallback =
    process.platform === "win32"
      ? [
          join(
            process.env.APPDATA ?? join(homedir(), "AppData", "Roaming"),
            "npm",
          ),
          join(process.env.USERPROFILE ?? homedir(), ".local", "bin"),
        ]
      : [
          join(homedir(), ".local/bin"),
          "/opt/homebrew/bin",
          "/usr/local/bin",
          join(homedir(), ".cargo/bin"),
          join(homedir(), ".bun/bin"),
        ];
  const shell = userShell();
  const start = `HIVE_START_${randomBytes(16).toString("hex")}`;
  const end = `HIVE_END_${randomBytes(16).toString("hex")}`;
  let shellPath = "";
  if (process.platform !== "win32")
    shellPath = await new Promise<string>((resolvePath) => {
      let out = "",
        settled = false;
      const child = spawn(
        shell,
        [
          "-ilc",
          `printf '%s\\n' '${start}'; /usr/bin/env; printf '%s\\n' '${end}'`,
        ],
        { stdio: ["ignore", "pipe", "ignore"], detached: true },
      );
      const finish = (value: string) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        resolvePath(value);
      };
      const timer = setTimeout(() => {
        if (child.pid)
          try {
            process.kill(-child.pid, "SIGKILL");
          } catch {}
        finish("");
      }, 5000);
      child.stdout?.on("data", (chunk: Buffer) => {
        out += chunk.toString();
      });
      child.once("error", () => finish(""));
      child.once("close", () => {
        const a = out.indexOf(`${start}\n`),
          b = out.indexOf(`\n${end}`, a + start.length + 1);
        const block =
          a >= 0 && b >= 0 ? out.slice(a + start.length + 1, b) : "";
        const line = block.split(/\r?\n/).find((x) => x.startsWith("PATH="));
        finish(line?.slice(5) ?? "");
      });
    });
  const values = [
    ...shellPath.split(delimiter),
    ...launch.split(delimiter),
    ...fallback,
  ].filter((x) => x && isAbsolute(x));
  return [...new Set(values.map((x) => resolve(x)))].join(delimiter);
}

export function findExecutable(
  name: string,
  path: string,
  projects: string[],
  worktrees: string[],
): string | null {
  const candidates =
    process.platform === "win32"
      ? [
          ...(process.env.PATHEXT ?? ".EXE;.CMD;.BAT")
            .split(";")
            .map((x) =>
              name.toLowerCase().endsWith(x.toLowerCase()) ? name : name + x,
            ),
        ]
      : [name];
  const roots = [...projects, ...worktrees].map((root) => {
    try {
      return realpathSync.native(root);
    } catch {
      return resolve(root);
    }
  });
  for (const dir of path.split(delimiter))
    for (const file of candidates) {
      const full = resolve(dir, file);
      try {
        const s = statSync(full);
        if (
          !s.isFile() ||
          (process.platform !== "win32" && (s.mode & 0o111) === 0)
        )
          continue;
        const target = realpathSync.native(full);
        if (
          roots.some((root) => {
            const r = relative(root, target);
            return r === "" || (!r.startsWith("..") && !isAbsolute(r));
          })
        )
          continue;
        return full;
      } catch {}
    }
  return null;
}
const definitions = [
  ["claude", "Claude Code", "claude"],
  ["codex", "Codex CLI", "codex"],
  ["gemini", "Gemini CLI", "gemini"],
  ["opencode", "OpenCode", "opencode"],
  ["muse", "Muse Code", "muse"],
  ["agy", "Antigravity", "agy"],
] as const;
function version(
  exe: string,
  env: Record<string, string>,
): Promise<{ version: string | null; problem: string | null }> {
  return new Promise((resolveVersion) => {
    const batch = process.platform === "win32" && /\.(cmd|bat)$/i.test(exe);
    const cmd = batch
      ? (process.env.ComSpec ??
        join(process.env.SystemRoot ?? "C:\\Windows", "System32", "cmd.exe"))
      : exe;
    const args = batch ? cmdVersionArgs(exe) : ["--version"];
    const child = spawn(cmd, args, {
      cwd: homedir(),
      env,
      stdio: ["ignore", "pipe", "ignore"],
      windowsHide: true,
      ...(batch ? { windowsVerbatimArguments: true } : {}),
      ...(process.platform === "win32" ? {} : { detached: true }),
    });
    let out = "",
      settled = false;
    const finish = (v: string | null, problem: string | null) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolveVersion({ version: v, problem });
    };
    const timer = setTimeout(() => {
      if (child.pid)
        try {
          process.kill(
            process.platform === "win32" ? child.pid : -child.pid,
            "SIGKILL",
          );
        } catch {}
      finish(null, "Version check timed out");
    }, 5000);
    child.stdout?.on("data", (chunk: Buffer) => {
      if (out.length < 65536)
        out += chunk.toString(
          "utf8",
          0,
          Math.min(chunk.length, 65536 - out.length),
        );
    });
    child.once("error", () => finish(null, "Could not start version check"));
    child.once("close", () => {
      const line = out
        .split(/\r?\n/)
        .find((x) => /\d+\.\d+/.test(x))
        ?.trim()
        .slice(0, 80);
      finish(
        line ?? null,
        line ? null : "The program did not report a version",
      );
    });
  });
}
export async function listAgents(
  path: string,
  envSource: NodeJS.ProcessEnv,
  projects: string[],
  worktrees: string[],
  rescan: boolean,
  cache: { value: AgentInfo[] | null; pending?: Promise<AgentInfo[]> },
): Promise<AgentInfo[]> {
  if (cache.value && !rescan) return cache.value;
  if (cache.pending) return cache.pending;
  const env = buildEnv(envSource, path);
  const pending = Promise.all(
    definitions.map(async ([id, name, exe]) => {
      const found = findExecutable(exe, path, projects, worktrees);
      if (!found)
        return {
          id,
          name,
          installed: false,
          path: null,
          version: null,
          problem: null,
        };
      return {
        id,
        name,
        installed: true,
        path: found,
        ...(await version(found, env)),
      };
    }),
  )
    .then((values) => {
      cache.value = values;
      return values;
    })
    .finally(() => {
      delete cache.pending;
    });
  cache.pending = pending;
  return pending;
}

import { spawn, execFile, type ChildProcess } from "node:child_process";
import { promisify } from "node:util";
import { StringDecoder } from "node:string_decoder";
import { setTimeout as delay } from "node:timers/promises";
import * as pty from "node-pty";
const execFileAsync = promisify(execFile);

export type TerminalChunk = {
  data: string;
  next: number;
  truncated: boolean;
  exited: boolean;
  exit_code: number | null;
};
export type Terminal = {
  read(after: number, waitMs: number): Promise<TerminalChunk>;
  write(data: string): void;
  resize(cols: number, rows: number): void;
  close(): Promise<void>;
  readonly exited: boolean;
  readonly exitCode: number | null;
};

export function openTerminal(options: {
  shell: string;
  /** On Windows, a string is passed on as it is, without more quoting. */
  args: string[] | string;
  cwd: string;
  env: Record<string, string>;
  cols: number;
  rows: number;
}): Terminal {
  const child = pty.spawn(options.shell, options.args, {
    cwd: options.cwd,
    env: options.env,
    cols: options.cols,
    rows: options.rows,
    name: "xterm-256color",
  });
  let output = "";
  let base = 0;
  let ended = false;
  let code: number | null = null;
  const waiters = new Set<() => void>();
  const wake = () => {
    for (const waiter of waiters) waiter();
    waiters.clear();
  };
  child.onData((data) => {
    output += data;
    if (output.length > 1_000_000) {
      const drop = output.length - 1_000_000;
      output = output.slice(drop);
      base += drop;
    }
    wake();
  });
  child.onExit((event) => {
    ended = true;
    code = event.exitCode;
    wake();
  });
  return {
    get exited() {
      return ended;
    },
    get exitCode() {
      return code;
    },
    async read(after, waitMs) {
      if (after >= base + output.length && !ended && waitMs > 0)
        await new Promise<void>((resolve) => {
          let timer: ReturnType<typeof setTimeout>;
          const done = () => {
            clearTimeout(timer);
            waiters.delete(done);
            resolve();
          };
          timer = setTimeout(done, waitMs);
          waiters.add(done);
        });
      const truncated = after < base;
      const start = Math.max(after, base) - base;
      let data = output.slice(start, start + 131072);
      if (data.length && /[\uD800-\uDBFF]$/.test(data))
        data = data.slice(0, -1);
      return {
        data,
        next: Math.max(after, base) + data.length,
        truncated,
        exited: ended,
        exit_code: code,
      };
    },
    write(data) {
      if (!ended)
        try {
          child.write(data);
        } catch {}
    },
    resize(cols, rows) {
      if (!ended)
        try {
          child.resize(cols, rows);
        } catch {}
    },
    async close() {
      if (ended) return;
      try {
        process.kill(-child.pid, "SIGHUP");
      } catch {
        try {
          child.kill();
        } catch {}
      }
      const until = Date.now() + 1500;
      while (!ended && Date.now() < until) await delay(20);
      if (!ended) {
        try {
          process.kill(-child.pid, "SIGKILL");
        } catch {}
      }
      const deadline = Date.now() + 1000;
      while (!ended && Date.now() < deadline) await delay(10);
      wake();
    },
  };
}

export type ProcessOutcome = {
  exit_code: number | null;
  signal: string | null;
  reason:
    "exited" | "cancelled" | "time_limit" | "silence_limit" | "spawn_failed";
};
export type ManagedProcess = {
  pid: number | null;
  started: Promise<string | null>;
  cancel(): void;
  done: Promise<ProcessOutcome>;
};
const win = process.platform === "win32";
export function executableInvocation(executable: string, args: string[]) {
  const batch = win && /\.(cmd|bat)$/i.test(executable);
  if (batch && args.some((arg) => /["%\r\n]/.test(arg)))
    throw new Error("Unsafe argument for Windows command wrapper");
  return batch
    ? {
        executable:
          process.env.ComSpec ??
          `${process.env.SystemRoot ?? "C:\\Windows"}\\System32\\cmd.exe`,
        args: [
          "/d",
          "/s",
          "/c",
          `\"\"${executable}\" ${args.map((arg) => (/[ &|<>()^]/.test(arg) ? `\"${arg}\"` : arg)).join(" ")}\"`,
        ],
        windowsVerbatimArguments: true,
      }
    : { executable, args, windowsVerbatimArguments: false };
}
const psPath = () =>
  `${process.env.SystemRoot ?? "C:\\Windows"}\\System32\\WindowsPowerShell\\v1.0\\powershell.exe`;
async function readStart(pid: number): Promise<string | null> {
  try {
    const result = win
      ? await execFileAsync(
          psPath(),
          [
            "-NoProfile",
            "-Command",
            `(Get-Process -Id ${pid}).StartTime.ToUniversalTime().ToFileTimeUtc()`,
          ],
          { encoding: "utf8", windowsHide: true },
        )
      : await execFileAsync("/bin/ps", ["-o", "lstart=", "-p", String(pid)], {
          encoding: "utf8",
          env: { ...process.env, LC_ALL: "C" },
        });
    return result.stdout.trim() || null;
  } catch {
    return null;
  }
}
function killTree(pid: number, signal: "SIGTERM" | "SIGKILL") {
  if (win) {
    const task = spawn(
      `${process.env.SystemRoot ?? "C:\\Windows"}\\System32\\taskkill.exe`,
      ["/PID", String(pid), "/T", "/F"],
      { windowsHide: true, stdio: "ignore" },
    );
    task.on("error", () => {});
  } else
    try {
      process.kill(-pid, signal);
    } catch {}
}

export function startProcess(options: {
  executable: string;
  args: string[];
  cwd: string;
  env: Record<string, string>;
  stdin?: string;
  windowsVerbatimArguments?: boolean;
  timeLimitMs: number;
  silenceLimitMs: number;
  onOutput(text: string, stream: "stdout" | "stderr"): void;
}): ManagedProcess {
  let child: ChildProcess;
  try {
    const invocation = executableInvocation(options.executable, options.args);
    child = spawn(invocation.executable, invocation.args, {
      cwd: options.cwd,
      env: options.env,
      shell: false,
      stdio: [options.stdin === undefined ? "ignore" : "pipe", "pipe", "pipe"],
      detached: !win,
      windowsHide: true,
      windowsVerbatimArguments:
        invocation.windowsVerbatimArguments || options.windowsVerbatimArguments,
    });
  } catch {
    return {
      pid: null,
      started: Promise.resolve(null),
      cancel() {},
      done: Promise.resolve({
        exit_code: null,
        signal: null,
        reason: "spawn_failed",
      }),
    };
  }
  // Without a listener a failed start would crash the runner.
  child.on("error", () => {});
  if (options.stdin !== undefined && child.stdin) {
    child.stdin.on("error", () => {});
    child.stdin.end(options.stdin);
  }
  if (!child.pid)
    return {
      pid: null,
      started: Promise.resolve(null),
      cancel() {},
      done: Promise.resolve({
        exit_code: null,
        signal: null,
        reason: "spawn_failed",
      }),
    };
  const pid = child.pid;
  const started = readStart(pid);
  let reason: ProcessOutcome["reason"] = "exited";
  let settled = false;
  let exited = false;
  let closed = false;
  let killTimer: ReturnType<typeof setTimeout> | undefined;
  let silenceTimer: ReturnType<typeof setTimeout> | undefined;
  const groupEmpty = () => {
    if (win) return true;
    try {
      process.kill(-pid, 0);
      return false;
    } catch {
      return true;
    }
  };
  const stop = (why: ProcessOutcome["reason"]) => {
    if (settled) return;
    if (!exited && reason === "exited") reason = why;
    killTree(pid, "SIGTERM");
    killTimer ??= setTimeout(() => killTree(pid, "SIGKILL"), 5000);
  };
  const resetSilence = () => {
    clearTimeout(silenceTimer);
    if (!exited)
      silenceTimer = setTimeout(
        () => stop("silence_limit"),
        options.silenceLimitMs,
      );
  };
  const done = new Promise<ProcessOutcome>((resolve) => {
    let exitCode: number | null = null;
    let signal: string | null = null;
    let groupTimer: ReturnType<typeof setInterval> | undefined;
    let drainTimer: ReturnType<typeof setTimeout> | undefined;
    const timeTimer = setTimeout(() => stop("time_limit"), options.timeLimitMs);
    resetSilence();
    /** Ends once the output is complete and nothing of the group is left. */
    const finish = () => {
      if (settled || !closed || !groupEmpty()) return;
      settled = true;
      clearTimeout(timeTimer);
      clearTimeout(silenceTimer);
      clearTimeout(killTimer);
      clearTimeout(drainTimer);
      clearInterval(groupTimer);
      resolve({ exit_code: exitCode, signal, reason });
    };
    const deliver = (text: string, stream: "stdout" | "stderr") => {
      if (!text) return;
      options.onOutput(text, stream);
      resetSilence();
    };
    for (const [stream, name] of [
      [child.stdout, "stdout"],
      [child.stderr, "stderr"],
    ] as const) {
      const decoder = new StringDecoder("utf8");
      stream?.on("data", (chunk: Buffer) =>
        deliver(decoder.write(chunk), name),
      );
      stream?.on("end", () => deliver(decoder.end(), name));
      stream?.on("error", () => {});
    }
    child.on("exit", (code, sig) => {
      exited = true;
      exitCode = code;
      signal = sig;
      clearTimeout(timeTimer);
      clearTimeout(silenceTimer);
      groupTimer = setInterval(finish, 25);
      // Something may still hold the pipes or live on in the group. After a
      // stop it has the rest of the 5 seconds to end by itself.
      drainTimer = setTimeout(
        () => {
          if (!win) {
            killTree(pid, "SIGTERM");
            setTimeout(() => !settled && killTree(pid, "SIGKILL"), 250);
          }
          child.stdout?.destroy();
          child.stderr?.destroy();
          closed = true;
          finish();
        },
        reason === "exited" ? 1000 : 5000,
      );
    });
    child.on("close", () => {
      closed = true;
      finish();
    });
  });
  return { pid, started, cancel: () => stop("cancelled"), done };
}

export async function killIfSame(
  pid: number,
  started: string,
): Promise<boolean> {
  if ((await readStart(pid)) !== started) return false;
  killTree(pid, "SIGTERM");
  if (win) return true;
  const deadline = Date.now() + 2000;
  while (Date.now() < deadline) {
    try {
      process.kill(-pid, 0);
    } catch {
      return true;
    }
    await delay(25);
  }
  killTree(pid, "SIGKILL");
  return true;
}

export function buildEnv(
  source: NodeJS.ProcessEnv,
  path: string,
): Record<string, string> {
  const windows = process.platform === "win32";
  const names = windows
    ? [
        "HOME",
        "USER",
        "LOGNAME",
        "SHELL",
        "LANG",
        "TMP",
        "TEMP",
        "SystemRoot",
        "SystemDrive",
        "ProgramFiles",
        "ProgramFiles(x86)",
        "ProgramData",
        "USERPROFILE",
        "USERNAME",
        "USERDOMAIN",
        "APPDATA",
        "LOCALAPPDATA",
        "HOMEDRIVE",
        "HOMEPATH",
        "PATHEXT",
        "ComSpec",
        "windir",
        "CommonProgramFiles",
        "CommonProgramFiles(x86)",
        "CommonProgramW6432",
        "ProgramW6432",
        "PUBLIC",
        "NUMBER_OF_PROCESSORS",
        "PROCESSOR_ARCHITECTURE",
        "OS",
      ]
    : ["HOME", "USER", "LOGNAME", "SHELL", "LANG", "TMPDIR", "TZ"];
  const result: Record<string, string> = {};
  for (const [key, value] of Object.entries(source))
    if (
      value !== undefined &&
      (names.some((n) =>
        windows ? n.toLowerCase() === key.toLowerCase() : n === key,
      ) ||
        (!windows && key.startsWith("LC_")))
    )
      result[key] = value;
  result.PATH = path;
  return result;
}

import { spawn, type ChildProcess } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { connect, type Socket } from "node:net";
import { PROTOCOL_VERSION } from "@the-hive/api-contracts";

export const entry = join(process.cwd(), "apps/runner/src/main.ts");

export function socketFor(dir: string): string {
  return process.platform === "win32"
    ? `\\\\.\\pipe\\${basename(dir)}`
    : join(dir, "s.sock");
}

export function rmTemp(path: string): void {
  rmSync(path, {
    recursive: true,
    force: true,
    maxRetries: 10,
    retryDelay: 100,
  });
}

export function temp(prefix = "the-hive-runner-"): string {
  return mkdtempSync(join(tmpdir(), prefix));
}

export function hello(token: string, id = "h") {
  return {
    method: "hello",
    id,
    token,
    hello: {
      surface: "desktop",
      app_version: "test",
      min_protocol: PROTOCOL_VERSION,
      max_protocol: PROTOCOL_VERSION,
    },
  };
}

export async function start(
  dir: string,
  socket = socketFor(dir),
  extra: string[] = [],
): Promise<ChildProcess> {
  const child = spawn(
    process.execPath,
    [entry, "--data-dir", dir, "--socket", socket, ...extra],
    { stdio: ["ignore", "pipe", "pipe"] },
  );
  let stderr = "";
  child.stderr?.setEncoding("utf8");
  child.stderr?.on("data", (c: string) => {
    stderr += c;
  });
  await new Promise<void>((resolve, reject) => {
    let out = "";
    const onData = (c: Buffer) => {
      out += c.toString();
      if (out.split("\n").includes("ready")) {
        child.stdout?.off("data", onData);
        resolve();
      }
    };
    child.stdout?.on("data", onData);
    child.once("exit", (code) =>
      reject(new Error(`Runner exited ${code} before ready: ${stderr}`)),
    );
    child.once("error", reject);
  });
  // Keep draining stdout so the pipe never blocks the child.
  child.stdout?.resume();
  return child;
}

export function waitExit(child: ChildProcess): Promise<number | null> {
  if (child.exitCode !== null || child.signalCode !== null)
    return Promise.resolve(child.exitCode);
  return new Promise((resolve) => child.once("exit", (code) => resolve(code)));
}

export async function stop(
  child: ChildProcess | undefined,
  signal: NodeJS.Signals = "SIGTERM",
): Promise<void> {
  if (!child || child.exitCode !== null || child.signalCode !== null) return;
  child.kill(signal);
  await waitExit(child);
}

export function rawConnect(socketPath: string): Promise<Socket> {
  return new Promise((resolve, reject) => {
    const s = connect(socketPath);
    s.once("connect", () => resolve(s));
    s.once("error", reject);
  });
}

export function waitClose(socket: Socket): Promise<void> {
  if (socket.destroyed) return Promise.resolve();
  return new Promise((resolve) => socket.once("close", () => resolve()));
}

/** Collect newline-delimited JSON lines until the socket closes. */
export function collectUntilClose(
  socket: Socket,
): Promise<Array<Record<string, unknown>>> {
  return new Promise((resolve) => {
    const lines: Array<Record<string, unknown>> = [];
    let data = "";
    socket.setEncoding("utf8");
    socket.on("data", (chunk: string) => {
      data += chunk;
      let i: number;
      while ((i = data.indexOf("\n")) >= 0) {
        lines.push(JSON.parse(data.slice(0, i)));
        data = data.slice(i + 1);
      }
    });
    socket.once("close", () => resolve(lines));
    socket.once("error", () => resolve(lines));
  });
}

/** Read exactly one line from a socket. */
export function readLine(socket: Socket): Promise<Record<string, unknown>> {
  return new Promise((resolve, reject) => {
    let data = "";
    let settled = false;
    const done = (fn: () => void) => {
      if (!settled) {
        settled = true;
        fn();
      }
    };
    socket.setEncoding("utf8");
    socket.on("data", (chunk: string) => {
      data += chunk;
      const i = data.indexOf("\n");
      if (i >= 0) done(() => resolve(JSON.parse(data.slice(0, i))));
    });
    socket.once("error", (e) => done(() => reject(e)));
    socket.once("close", () =>
      done(() => reject(new Error("Connection closed before a reply"))),
    );
  });
}

export function ask(
  socketPath: string,
  messages: unknown[],
): Promise<Array<Record<string, unknown>>> {
  return new Promise((resolve, reject) => {
    const socket = connect(socketPath);
    let data = "";
    let settled = false;
    const lines: Array<Record<string, unknown>> = [];
    const fail = (e: Error) => {
      if (!settled) {
        settled = true;
        reject(e);
      }
    };
    socket.setEncoding("utf8");
    socket.on("data", (chunk: string) => {
      data += chunk;
      let i: number;
      while ((i = data.indexOf("\n")) >= 0) {
        lines.push(JSON.parse(data.slice(0, i)));
        data = data.slice(i + 1);
        if (lines.length === messages.length && !settled) {
          settled = true;
          socket.end();
          resolve(lines);
        }
      }
    });
    socket.on("error", fail);
    socket.on("close", () =>
      fail(
        new Error(
          `Connection closed before all replies (${lines.length}/${messages.length})`,
        ),
      ),
    );
    socket.on("connect", () =>
      messages.forEach((m) => socket.write(`${JSON.stringify(m)}\n`)),
    );
  });
}

import { createServer, connect, type Server, type Socket } from "node:net";
import { randomBytes, randomUUID, timingSafeEqual } from "node:crypto";
import {
  chmodSync,
  lstatSync,
  mkdirSync,
  realpathSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { homedir, hostname } from "node:os";
import { isAbsolute, join, parse, resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { openDatabase } from "@the-hive/database";
import { PROTOCOL_VERSION } from "@the-hive/api-contracts";
import { RequestSchema, type Request } from "./protocol.ts";
import { createAccount, keychainStore } from "./account.ts";

const VERSION = "0.0.0";
const MAX_FRAME = 1024 * 1024;
const args = process.argv.slice(2);
if (args.includes("--self-test")) {
  const { runSelfTest } = await import("./self-test.ts");
  process.exit(await runSelfTest());
}
function option(name: string): string | undefined {
  const i = args.indexOf(name);
  return i < 0 ? undefined : args[i + 1];
}
function defaultDir(): string {
  if (process.platform === "darwin")
    return join(homedir(), "Library", "Application Support", "The Hive");
  if (process.platform === "win32")
    return join(
      process.env.LOCALAPPDATA ?? join(homedir(), "AppData", "Local"),
      "The Hive Data",
    ); // Keep user data outside the NSIS install directory.
  return join(
    process.env.XDG_DATA_HOME ?? join(homedir(), ".local", "share"),
    "The Hive",
  );
}
const helloTimeoutRaw = Number(option("--hello-timeout-ms") ?? "5000");
const helloTimeoutMs =
  Number.isFinite(helloTimeoutRaw) && helloTimeoutRaw > 0
    ? Math.floor(helloTimeoutRaw)
    : 5000;
const dataDir = resolve(option("--data-dir") ?? defaultDir());
const socketPath =
  option("--socket") ??
  (process.platform === "win32"
    ? `\\\\.\\pipe\\the-hive-runner-${process.env.USERNAME ?? "user"}`
    : join(dataDir, "runner.sock"));
if (process.platform !== "win32" && Buffer.byteLength(socketPath) >= 104) {
  console.error("Socket path must be shorter than 104 bytes on macOS and Unix");
  process.exit(2);
}
mkdirSync(dataDir, { recursive: true, mode: 0o700 });
if (process.platform !== "win32") chmodSync(dataDir, 0o700);
const token = randomBytes(32);
const tokenPath = join(dataDir, "runner.token");
// Holding a SQLite write lock serializes startup and is released by the OS on crash.
const startupLock = new DatabaseSync(join(dataDir, "runner.lock.sqlite"));
try {
  startupLock.exec("PRAGMA busy_timeout=0; BEGIN EXCLUSIVE");
} catch {
  startupLock.close();
  console.error("Another Hive runner instance is already running");
  process.exit(3);
}
if (process.platform !== "win32") {
  const active = await new Promise<"active" | "stale" | "error">(
    (resolveActive) => {
      const probe = connect(socketPath);
      probe.once("connect", () => {
        probe.destroy();
        resolveActive("active");
      });
      probe.once("error", (error: NodeJS.ErrnoException) =>
        resolveActive(
          error.code === "ECONNREFUSED" || error.code === "ENOENT"
            ? "stale"
            : "error",
        ),
      );
    },
  );
  if (active === "active") {
    console.error("Another Hive runner instance is already running");
    process.exit(3);
  }
  if (active === "error") {
    console.error("Unable to check the existing runner socket safely");
    process.exit(1);
  }
  if (active === "stale") {
    try {
      if (!lstatSync(socketPath).isSocket()) {
        console.error("Socket path exists and is not a socket");
        process.exit(1);
      }
      rmSync(socketPath);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    }
  }
}
const db = openDatabase(join(dataDir, "the-hive.sqlite"));
const account = createAccount({
  store: keychainStore(dataDir),
  deviceName:
    hostname()
      .replace(/\.(local|lan)$/i, "")
      .slice(0, 80) || "This computer",
  platform: process.platform === "win32" ? "windows" : "macos",
});
const started = Date.now();
let server: Server;
let shuttingDown = false;
let ready = false;
const sockets = new Set<Socket>();
let active = 0;
let finalizeWhenIdle: (() => void) | undefined;
let finished = false;
let ownsSocket = false;

function finish(): void {
  if (finished) return;
  if (active) {
    finalizeWhenIdle = finish;
    return;
  }
  finished = true;
  db.close();
  if (ownsSocket && process.platform !== "win32")
    rmSync(socketPath, { force: true });
  rmSync(tokenPath, { force: true });
  try {
    startupLock.exec("ROLLBACK");
  } catch {}
  startupLock.close();
  process.exit(0);
}
function shutdown(): void {
  if (shuttingDown) return;
  shuttingDown = true;
  account.close();
  server.close(() => finish());
  for (const socket of sockets) socket.end();
  setTimeout(() => {
    for (const socket of sockets) socket.destroy();
  }, 1000);
}
if (args.includes("--parent-stdin")) {
  process.stdin.resume();
  process.stdin.once("end", shutdown);
}
function send(socket: Socket, value: unknown): void {
  if (!socket.destroyed) socket.write(`${JSON.stringify(value)}\n`);
}
function errorMessage(
  code: string,
  message: string,
): { code: string; message: string } {
  return { code, message };
}
function handle(socket: Socket, request: Request): unknown {
  if (request.method === "hello")
    return { version: VERSION, pid: process.pid, protocol: PROTOCOL_VERSION };
  if (request.method === "ping") return { pong: true };
  if (request.method === "status")
    return {
      version: VERSION,
      pid: process.pid,
      uptime: Math.floor((Date.now() - started) / 1000),
      protocol: PROTOCOL_VERSION,
    };
  if (request.method === "projects.list")
    return db
      .prepare(
        "SELECT id,name,root_path,default_branch,remote_enabled FROM projects ORDER BY name",
      )
      .all();
  if (request.method === "projects.add") {
    if (!isAbsolute(request.path))
      throw Object.assign(new Error("Project path must be absolute"), {
        code: "INVALID_PATH",
      });
    let path: string;
    try {
      path = realpathSync.native(request.path);
    } catch {
      throw Object.assign(
        new Error("Project directory does not exist or cannot be accessed"),
        { code: "INVALID_PATH" },
      );
    }
    // Native realpaths preserve Windows casing and expand 8.3 aliases.
    const root = parse(path).root;
    const home = realpathSync.native(homedir());
    let dataReal = dataDir;
    try {
      dataReal = realpathSync.native(dataDir);
    } catch {
      dataReal = resolve(dataDir);
    }
    const sep = process.platform === "win32" ? "\\" : "/";
    const isAncestorOf = (ancestor: string, target: string) =>
      target.startsWith(ancestor + sep);
    if (
      path === root ||
      path === home ||
      isAncestorOf(path, home) ||
      path === dataReal ||
      isAncestorOf(path, dataReal) ||
      isAncestorOf(dataReal, path)
    )
      throw Object.assign(
        new Error(
          "Filesystem root, home directory and its ancestors, and the runner data directory cannot be projects",
        ),
        { code: "INVALID_PATH" },
      );
    if (!statSync(path).isDirectory())
      throw Object.assign(new Error("Project path must be a directory"), {
        code: "INVALID_PATH",
      });
    if (db.prepare("SELECT 1 FROM projects WHERE root_path=?").get(path))
      throw Object.assign(new Error("Project is already registered"), {
        code: "DUPLICATE_PROJECT",
      });
    const id = randomUUID();
    const name = path.slice(
      path.lastIndexOf(process.platform === "win32" ? "\\" : "/") + 1,
    );
    db.prepare("INSERT INTO projects(id,name,root_path) VALUES(?,?,?)").run(
      id,
      name,
      path,
    );
    return {
      id,
      name,
      root_path: path,
      default_branch: "main",
      remote_enabled: 0,
    };
  }
  if (request.method === "projects.remove")
    return {
      removed:
        db.prepare("DELETE FROM projects WHERE id=?").run(request.projectId)
          .changes === 1,
    };
  if (request.method === "account.status") return account.status();
  if (request.method === "account.sign_in")
    return account.signIn(request.email, request.password);
  if (request.method === "account.google") return account.google();
  if (request.method === "account.cancel") return account.cancel();
  if (request.method === "account.sign_out") return account.signOut();
  if (request.method === "shutdown") {
    queueMicrotask(shutdown);
    return { shuttingDown: true };
  }
  return {};
}
function serve(socket: Socket): void {
  if (sockets.size >= 32) {
    socket.destroy();
    return;
  }
  sockets.add(socket);
  let pending: Buffer[] = [];
  let pendingBytes = 0;
  let ended = false;
  let authenticated = false;
  let timedOut = false;
  const timeout = setTimeout(() => {
    timedOut = true;
    socket.destroy();
  }, helloTimeoutMs);
  socket.on("close", () => {
    clearTimeout(timeout);
    sockets.delete(socket);
  });
  // Returns false when the connection is finished.
  function processLine(lineBuf: Buffer): boolean {
    const line = lineBuf.toString("utf8");
    let raw: unknown;
    try {
      raw = JSON.parse(line);
    } catch {
      send(socket, {
        id: null,
        error: errorMessage("INVALID_JSON", "Malformed JSON frame"),
      });
      ended = true;
      socket.end();
      return false;
    }
    const parsed = RequestSchema.safeParse(raw);
    if (!parsed.success) {
      const candidate =
        typeof raw === "object" && raw !== null && "id" in raw
          ? (raw as { id: unknown }).id
          : null;
      const id =
        typeof candidate === "string" && candidate.length <= 200
          ? candidate
          : null;
      send(socket, {
        id,
        error: errorMessage(
          "INVALID_REQUEST",
          "Request does not match the protocol",
        ),
      });
      ended = true;
      socket.end();
      return false;
    }
    const request = parsed.data;
    if (!authenticated) {
      if (request.method !== "hello" || timedOut) {
        socket.destroy();
        return false;
      }
      const supplied = Buffer.from(request.token, "hex");
      if (
        supplied.length !== token.length ||
        !timingSafeEqual(supplied, token) ||
        request.hello.min_protocol > PROTOCOL_VERSION ||
        request.hello.max_protocol < PROTOCOL_VERSION
      ) {
        socket.destroy();
        return false;
      }
      authenticated = true;
      clearTimeout(timeout);
      send(socket, { id: request.id, result: handle(socket, request) });
      return true;
    }
    if (request.method === "hello") {
      send(socket, {
        id: request.id,
        error: errorMessage(
          "ALREADY_AUTHENTICATED",
          "Connection is already authenticated",
        ),
      });
      return true;
    }
    active++;
    const finished = () => {
      active--;
      if (active === 0 && finalizeWhenIdle) finalizeWhenIdle();
    };
    const failed = (error: unknown) => {
      const e = error as Error & { code?: string };
      const known = e.code === "INVALID_PATH" || e.code === "DUPLICATE_PROJECT";
      send(socket, {
        id: request.id,
        error: errorMessage(
          known ? e.code! : "REQUEST_FAILED",
          known ? e.message : "Request could not be completed",
        ),
      });
    };
    // Answer at once when possible: a shutdown closes the socket right after.
    try {
      const result = handle(socket, request);
      if (result instanceof Promise) {
        void result
          .then((value) => send(socket, { id: request.id, result: value }))
          .catch(failed)
          .finally(finished);
        return true;
      }
      send(socket, { id: request.id, result });
    } catch (error) {
      failed(error);
    }
    finished();
    return true;
  }
  socket.on("data", (chunk: Buffer) => {
    if (socket.destroyed || ended) return;
    if (!chunk.includes(0x0a)) {
      pending.push(chunk);
      pendingBytes += chunk.length;
      if (pendingBytes > MAX_FRAME) socket.destroy();
      return;
    }
    const all =
      pending.length === 0 ? chunk : Buffer.concat([...pending, chunk]);
    pending = [];
    pendingBytes = 0;
    let start = 0;
    let idx: number;
    while ((idx = all.indexOf(0x0a, start)) >= 0) {
      const lineBuf = all.subarray(start, idx);
      start = idx + 1;
      if (lineBuf.length > MAX_FRAME) {
        socket.destroy();
        return;
      }
      if (!processLine(Buffer.from(lineBuf))) return;
      if (socket.destroyed) return;
    }
    const rest = all.subarray(start);
    if (rest.length > MAX_FRAME) {
      socket.destroy();
      return;
    }
    if (rest.length) {
      const copy = Buffer.from(rest);
      pending = [copy];
      pendingBytes = copy.length;
    }
  });
}
function listen(): void {
  server = createServer((socket) => {
    if (shuttingDown || !ready) {
      socket.destroy();
      return;
    }
    serve(socket);
  });
  server.once("error", (error: NodeJS.ErrnoException) => {
    if (error.code === "EADDRINUSE") {
      console.error("Another Hive runner instance is already running");
      process.exitCode = 3;
    } else {
      console.error(
        `Unable to start runner socket: ${error.code ?? error.message}`,
      );
      process.exitCode = 1;
    }
    try {
      db.close();
    } catch {}
    try {
      startupLock.exec("ROLLBACK");
      startupLock.close();
    } catch {}
    process.exit(error.code === "EADDRINUSE" ? 3 : 1);
  });
  server.listen(socketPath, () => {
    ownsSocket = true;
    try {
      writeFileSync(tokenPath, token.toString("hex"), {
        mode: 0o600,
        flag: "w",
      });
      if (process.platform !== "win32") chmodSync(tokenPath, 0o600);
      ready = true;
      console.log("ready");
    } catch {
      console.error("Unable to write runner token");
      server.close(() => {
        try {
          rmSync(socketPath, { force: true });
        } catch {}
        ownsSocket = false;
        try {
          db.close();
        } catch {}
        try {
          startupLock.exec("ROLLBACK");
          startupLock.close();
        } catch {}
        process.exit(1);
      });
    }
  });
}
listen();
process.on("SIGTERM", shutdown);
process.on("SIGINT", shutdown);

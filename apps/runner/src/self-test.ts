import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import { openDatabase } from "@the-hive/database";
import * as pty from "node-pty";
import { Entry } from "@napi-rs/keyring";

export async function runSelfTest(): Promise<number> {
  const dir = mkdtempSync(join(tmpdir(), "the-hive-self-test-"));
  const result: Record<string, boolean> = {
    pty: false,
    sqlite: false,
    keyring: false,
  };
  const deadline = Date.now() + 10_000;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const part = async (
    name: keyof typeof result,
    fn: () => Promise<boolean> | boolean,
  ) => {
    const remaining = deadline - Date.now();
    if (remaining <= 0) return;
    try {
      result[name] = await Promise.race([
        Promise.resolve().then(fn),
        new Promise<never>((_, reject) => {
          timer = setTimeout(() => reject(new Error("timed out")), remaining);
        }),
      ]);
    } catch {
      result[name] = false;
    } finally {
      if (timer) clearTimeout(timer);
      timer = undefined;
    }
  };
  try {
    await part(
      "pty",
      () =>
        new Promise<boolean>((resolve) => {
          const child = pty.spawn(
            process.execPath,
            ["-e", "process.stdout.write('the-hive-pty-ok')"],
            {
              name: "xterm",
              cols: 80,
              rows: 24,
              cwd: dir,
              env: process.env as Record<string, string>,
            },
          );
          let output = "";
          child.onData((data) => {
            output += data;
            // No kill: the child ends by itself, and on Windows killing a
            // finished one makes node-pty's console helper crash.
            if (output.includes("the-hive-pty-ok")) resolve(true);
          });
          child.onExit(({ exitCode }) =>
            resolve(exitCode === 0 && output.includes("the-hive-pty-ok")),
          );
        }),
    );
    await part("sqlite", () => {
      const db = openDatabase(join(dir, "test.sqlite"));
      try {
        db.exec(
          "CREATE TABLE self_test(value TEXT); INSERT INTO self_test VALUES ('ok')",
        );
        return (
          (db.prepare("SELECT value FROM self_test").get() as { value: string })
            .value === "ok"
        );
      } finally {
        db.close();
      }
    });
    await part("keyring", () => {
      const service = "dev.thehive.selftest",
        account = randomUUID(),
        secret = randomUUID(),
        entry = new Entry(service, account);
      try {
        entry.setPassword(secret);
        return entry.getPassword() === secret;
      } finally {
        entry.deletePassword();
      }
    });
    console.log(
      Object.entries(result)
        .map(([name, ok]) => `${name.padEnd(7)} ${ok ? "PASS" : "FAIL"}`)
        .join("\n"),
    );
    return Object.values(result).every(Boolean) ? 0 : 1;
  } finally {
    if (timer) clearTimeout(timer);
    rmSync(dir, {
      recursive: true,
      force: true,
      maxRetries: 10,
      retryDelay: 100,
    });
  }
}

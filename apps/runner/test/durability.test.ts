import { test } from "node:test";
import assert from "node:assert/strict";
import type { ChildProcess } from "node:child_process";
import { mkdirSync, readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import {
  ask,
  hello,
  rawConnect,
  readLine,
  start,
  stop,
  temp,
} from "./helpers.ts";

test("kill -9 during projects.add loop: acked projects survive restart, integrity ok", async () => {
  const dir = temp();
  const base = temp("hive-proj-");
  const socket = join(dir, "s.sock");
  let child: ChildProcess | undefined;
  let child2: ChildProcess | undefined;
  let client;
  try {
    const projects: string[] = [];
    for (let i = 0; i < 20; i++) {
      const p = join(base, `p${i}`);
      mkdirSync(p);
      projects.push(p);
    }
    child = await start(dir, socket);
    const token = readFileSync(join(dir, "runner.token"), "utf8");
    client = await rawConnect(socket);
    client.write(`${JSON.stringify(hello(token))}\n`);
    assert.equal((await readLine(client)).id, "h");
    const acked: string[] = [];
    for (const p of projects) {
      client.write(
        `${JSON.stringify({ method: "projects.add", id: `a-${acked.length}`, path: p })}\n`,
      );
      const reply = await readLine(client);
      assert.ok((reply as { result?: unknown }).result, JSON.stringify(reply));
      // server returns the canonical (realpath) root_path
      acked.push((reply as { result: { root_path: string } }).result.root_path);
      if (acked.length === 8) break;
    }
    client.destroy();
    client = undefined;
    await stop(child, "SIGKILL");
    child = undefined;

    child2 = await start(dir, socket);
    const token2 = readFileSync(join(dir, "runner.token"), "utf8");
    const listed = await ask(socket, [
      hello(token2),
      { method: "projects.list", id: "l" },
    ]);
    const roots = (
      listed[1] as { result: Array<{ root_path: string }> }
    ).result.map((r) => r.root_path);
    for (const a of acked)
      assert.ok(roots.includes(a), `acked ${a} missing after restart`);
    await stop(child2);
    child2 = undefined;

    const db = new DatabaseSync(join(dir, "hive.sqlite"));
    try {
      const row = db.prepare("PRAGMA integrity_check").get() as Record<
        string,
        unknown
      >;
      assert.equal(Object.values(row)[0], "ok");
    } finally {
      db.close();
    }
  } finally {
    client?.destroy();
    if (child) await stop(child, "SIGKILL");
    if (child2) await stop(child2, "SIGKILL");
    rmSync(dir, { recursive: true, force: true });
    rmSync(base, { recursive: true, force: true });
  }
});

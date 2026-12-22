import { test } from "node:test";
import assert from "node:assert/strict";
import type { ChildProcess } from "node:child_process";
import {
  mkdirSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { homedir } from "node:os";
import { dirname, join, parse } from "node:path";
import { ask, hello, start, stop, temp } from "./helpers.ts";

test("path rules for projects.add", async () => {
  const dir = temp();
  const base = temp("hive-proj-");
  const socket = join(dir, "s.sock");
  let child: ChildProcess | undefined;
  try {
    child = await start(dir, socket);
    const token = readFileSync(join(dir, "runner.token"), "utf8");
    const h = hello(token);
    const add = async (path: string) =>
      (
        await ask(socket, [h, { method: "projects.add", id: "x", path }])
      )[1] as {
        result?: { id: string };
        error?: { code: string };
      };

    const good = join(base, "good");
    mkdirSync(good);
    const ok = await add(good);
    assert.ok(ok.result?.id, JSON.stringify(ok));
    assert.equal((await add(good)).error?.code, "DUPLICATE_PROJECT");
    // remove works
    const removed = (
      await ask(socket, [
        h,
        { method: "projects.remove", id: "r", projectId: ok.result!.id },
      ])
    )[1] as { result: { removed: boolean } };
    assert.equal(removed.result.removed, true);

    assert.equal((await add("relative/path")).error?.code, "INVALID_PATH");
    assert.equal(
      (await add(join(base, "missing"))).error?.code,
      "INVALID_PATH",
    );
    assert.equal((await add(parse(good).root)).error?.code, "INVALID_PATH");
    assert.equal((await add(homedir())).error?.code, "INVALID_PATH");
    assert.equal((await add(dirname(homedir()))).error?.code, "INVALID_PATH");
    assert.equal((await add(dir)).error?.code, "INVALID_PATH");
    const dataChild = join(dir, "nested-project");
    mkdirSync(dataChild);
    assert.equal((await add(dataChild)).error?.code, "INVALID_PATH");
    // a file, not a directory
    const file = join(base, "file.txt");
    writeFileSync(file, "x");
    assert.equal((await add(file)).error?.code, "INVALID_PATH");
    // symlink to home
    const link = join(base, "home-link");
    symlinkSync(homedir(), link, "dir");
    assert.equal((await add(link)).error?.code, "INVALID_PATH");
    // symlink to a real project is accepted (resolves to it)
    const linkGood = join(base, "good-link");
    symlinkSync(good, linkGood, "dir");
    const viaLink = await add(linkGood);
    assert.ok(viaLink.result?.id, JSON.stringify(viaLink));
  } finally {
    if (child) await stop(child);
    rmSync(dir, { recursive: true, force: true });
    rmSync(base, { recursive: true, force: true });
  }
});

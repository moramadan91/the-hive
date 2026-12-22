import { test } from "node:test";
import assert from "node:assert/strict";
import type { ChildProcess } from "node:child_process";
import { mkdirSync, readFileSync, symlinkSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join, parse } from "node:path";
import { socketFor, rmTemp, ask, hello, start, stop, temp } from "./helpers.ts";

test("Windows and macOS path casing is canonicalized", async () => {
  if (process.platform !== "darwin" && process.platform !== "win32") return;
  const dir = temp();
  const base = temp("the-hive-proj-");
  const good = join(base, "GoodProject");
  mkdirSync(good);
  let child: ChildProcess | undefined;
  try {
    child = await start(dir);
    const token = readFileSync(join(dir, "runner.token"), "utf8");
    const home = homedir().toUpperCase();
    const replies = await ask(socketFor(dir), [
      hello(token),
      { method: "projects.add", id: "home", path: home },
      { method: "projects.add", id: "good", path: good },
      { method: "projects.add", id: "duplicate", path: good.toUpperCase() },
    ]);
    assert.equal((replies[1]?.error as { code: string }).code, "INVALID_PATH");
    assert.equal(
      (replies[3]?.error as { code: string }).code,
      "DUPLICATE_PROJECT",
    );
  } finally {
    if (child) await stop(child);
    rmTemp(dir);
    rmTemp(base);
  }
});

test("path rules for projects.add", async () => {
  const dir = temp();
  const base = temp("the-hive-proj-");
  const socket = socketFor(dir);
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
    symlinkSync(homedir(), link, "junction");
    assert.equal((await add(link)).error?.code, "INVALID_PATH");
    // symlink to a real project is accepted (resolves to it)
    const linkGood = join(base, "good-link");
    symlinkSync(good, linkGood, "junction");
    const viaLink = await add(linkGood);
    assert.ok(viaLink.result?.id, JSON.stringify(viaLink));
  } finally {
    if (child) await stop(child);
    rmTemp(dir);
    rmTemp(base);
  }
});

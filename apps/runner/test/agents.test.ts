import { test } from "node:test";
import assert from "node:assert/strict";
import {
  mkdtempSync,
  mkdirSync,
  symlinkSync,
  writeFileSync,
  chmodSync,
  rmSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, delimiter } from "node:path";
import { findExecutable, cmdVersionArgs, buildPath } from "../src/agents.ts";

test("findExecutable accepts PATH files and refuses project targets through symlinks", (t) => {
  if (process.platform === "win32") return t.skip("POSIX executable fixtures");
  const base = mkdtempSync(join(tmpdir(), "hive-agents-"));
  try {
    const bin = join(base, "bin"),
      project = join(base, "project");
    mkdirSync(bin);
    mkdirSync(project);
    const exe = join(bin, "fake");
    writeFileSync(exe, "#!/bin/sh\necho fake 1.2.3\n");
    chmodSync(exe, 0o755);
    assert.equal(findExecutable("fake", bin, [project], []), exe);
    const inside = join(project, "inside");
    writeFileSync(inside, "#!/bin/sh\n");
    chmodSync(inside, 0o755);
    assert.equal(findExecutable("inside", project, [project], []), null);
    symlinkSync(inside, join(bin, "linked"));
    assert.equal(findExecutable("linked", bin, [project], []), null);
  } finally {
    rmSync(base, { recursive: true, force: true });
  }
});

test("PATH probe returns absolute, unique entries and batch quoting is stable", async () => {
  const path = await buildPath();
  const entries = path.split(delimiter);
  assert.ok(entries.every((x) => x.startsWith("/") || /^[A-Za-z]:\\/.test(x)));
  assert.equal(new Set(entries).size, entries.length);
  assert.deepEqual(cmdVersionArgs("C:\\Program Files\\tool.cmd"), [
    "/d",
    "/s",
    "/c",
    '\"\"C:\\Program Files\\tool.cmd\" --version\"',
  ]);
});
